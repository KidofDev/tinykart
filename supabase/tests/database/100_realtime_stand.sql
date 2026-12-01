-- Realtime : politiques sur realtime.messages pour les canaux `stand:<id>`.
begin;

select plan(17);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'anon', true);
  perform set_config('role', 'anon', true);
end $$;
-- Realtime fixe le topic du message avant l'évaluation des politiques.
create function tests.n_msgs(t text) returns bigint language plpgsql as $$
begin
  perform set_config('realtime.topic', t, true);
  return (select count(*) from realtime.messages where topic = t);
end $$;
create function tests.set_topic(t text) returns void language sql as $$
  select set_config('realtime.topic', t, true)
$$;
grant execute on function tests.n_msgs(text), tests.set_topic(text) to anon, authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'a@test.local'),
  ('00000000-0000-4000-8000-00000000000b', 'b@test.local'),
  ('00000000-0000-4000-8000-00000000000c', 'c@test.local');

select tests.as_user('00000000-0000-4000-8000-00000000000a');
select set_config('tests.s', (select to_jsonb(s)::text from public.create_live_session('x', 'Circuit') s), true);
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select count(*) from public.join_live_session(current_setting('tests.s')::jsonb ->> 'code');
reset role;
select set_config('tests.topic', current_setting('tests.s')::jsonb ->> 'topic', true);

select is((select count(*)::int from pg_policies where schemaname = 'realtime'
           and tablename = 'messages' and policyname in ('stand: read', 'stand: send')), 2,
  'deux politiques stand');

-- message d'amorce posé par le serveur
insert into realtime.messages (topic, extension, event, payload, private)
  values (current_setting('tests.topic'), 'broadcast', 'state', '{"n":1}', true);

-- propriétaire
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select tests.set_topic(current_setting('tests.topic'));
select is(tests.n_msgs(current_setting('tests.topic')), 1::bigint, 'le pilote lit le canal');
select lives_ok($$insert into realtime.messages (topic, extension, event, payload, private)
  values (current_setting('tests.topic'), 'broadcast', 'lap', '{"n":1}', true)$$, 'le pilote écrit (broadcast)');
select lives_ok($$insert into realtime.messages (topic, extension, event, payload, private)
  values (current_setting('tests.topic'), 'presence', 'sync', '{}', true)$$, 'le pilote écrit (presence)');
select throws_ok($$insert into realtime.messages (topic, extension, event, payload, private)
  values (current_setting('tests.topic'), 'postgres_changes', 'x', '{}', true)$$,
  '42501', null, 'autre extension refusée');

-- invité
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select tests.set_topic(current_setting('tests.topic'));
select is(tests.n_msgs(current_setting('tests.topic')), 3::bigint, 'l''invité lit le canal');
select lives_ok($$insert into realtime.messages (topic, extension, event, payload, private)
  values (current_setting('tests.topic'), 'broadcast', 'msg', '{"id":"a1","c":"BOX"}', true)$$,
  'l''invité écrit');

-- étranger
select tests.as_user('00000000-0000-4000-8000-00000000000c');
select tests.set_topic(current_setting('tests.topic'));
select is(tests.n_msgs(current_setting('tests.topic')), 0::bigint, 'un étranger ne lit rien');
select throws_ok($$insert into realtime.messages (topic, extension, event, payload, private)
  values (current_setting('tests.topic'), 'broadcast', 'msg', '{}', true)$$,
  '42501', null, 'un étranger n''écrit pas');

-- topics invalides, même pour le pilote
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select tests.set_topic('stand:pas-un-uuid');
select throws_ok($$insert into realtime.messages (topic, extension, event, payload, private)
  values ('stand:pas-un-uuid', 'broadcast', 'x', '{}', true)$$, '42501', null, 'topic mal formé refusé');
select tests.set_topic('autre:canal');
select throws_ok($$insert into realtime.messages (topic, extension, event, payload, private)
  values ('autre:canal', 'broadcast', 'x', '{}', true)$$, '42501', null, 'autre préfixe refusé');

-- anonyme
select tests.as_anon();
select is(tests.n_msgs(current_setting('tests.topic')), 0::bigint, 'anonyme : aucune lecture');
select throws_ok($$insert into realtime.messages (topic, extension, event, payload, private)
  values (current_setting('tests.topic'), 'broadcast', 'x', '{}', true)$$,
  '42501', null, 'anonyme : aucune écriture');

-- invité retiré
reset role;
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select public.kick_live_member((current_setting('tests.s')::jsonb ->> 'id')::uuid,
  '00000000-0000-4000-8000-00000000000b');
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is(tests.n_msgs(current_setting('tests.topic')), 0::bigint, 'un invité retiré perd l''accès');

-- session expirée
reset role;
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is(tests.n_msgs(current_setting('tests.topic')), 4::bigint, 'le pilote lit encore');
reset role;
update public.live_sessions set expires_at = now() - interval '1 minute'
  where id = (current_setting('tests.s')::jsonb ->> 'id')::uuid;
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is(tests.n_msgs(current_setting('tests.topic')), 0::bigint, 'session expirée : plus d''accès');

-- session terminée
reset role;
update public.live_sessions set expires_at = now() + interval '1 hour', status = 'ended'
  where id = (current_setting('tests.s')::jsonb ->> 'id')::uuid;
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is(tests.n_msgs(current_setting('tests.topic')), 0::bigint, 'session terminée : plus d''accès');
reset role;

select * from finish();
rollback;
