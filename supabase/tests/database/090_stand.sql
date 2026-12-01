-- Mode stand : sessions en direct, codes d'invitation, accréditations du canal Realtime
-- (`private.can_access_stand`), anti force brute, blocages.
begin;

select plan(55);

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

-- accès au canal d'une session, vu par l'utilisateur courant
create function tests.can(sid uuid) returns boolean language sql as $$
  select private.can_access_stand('stand:' || sid::text)
$$;

create function tests.create_n(n int) returns void language plpgsql as $$
declare i int;
begin
  for i in 1..n loop
    perform public.create_live_session();
  end loop;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'a@test.local'),
  ('00000000-0000-4000-8000-00000000000b', 'b@test.local'),
  ('00000000-0000-4000-8000-00000000000c', 'c@test.local'),
  ('00000000-0000-4000-8000-00000000000d', 'd@test.local');
update public.profiles set username = 'Ann' where id = '00000000-0000-4000-8000-00000000000a';

-- ================================================================== création
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select set_config('tests.s1', (select to_jsonb(s)::text from public.create_live_session('sess-1', 'Circuit test') s), true);
select matches(current_setting('tests.s1')::jsonb ->> 'code', '^[A-HJ-NP-Z2-9]{6}$', 'code : 6 caractères sans I, O, 0, 1');
select is(current_setting('tests.s1')::jsonb ->> 'topic', 'stand:' || (current_setting('tests.s1')::jsonb ->> 'id'),
          'topic Realtime : stand:<id>');
select ok((current_setting('tests.s1')::jsonb ->> 'expires_at')::timestamptz between now() + interval '11 hours 59 minutes'
          and now() + interval '12 hours 1 minute', 'expiration : 12 heures');
select is((select count(*)::int from public.live_sessions where status = 'open'), 1, 'une session ouverte');

select set_config('tests.s2', (select to_jsonb(s)::text from public.create_live_session() s), true);
select is((select count(*)::int from public.live_sessions where status = 'open'), 1,
          'en ouvrir une autre termine la précédente');
select is((select status from public.live_sessions where id = (current_setting('tests.s1')::jsonb ->> 'id')::uuid),
          'ended', 'la précédente est terminée');
select throws_ok($$select tests.create_n(11)$$, 'P0001', 'rate_limited', 'création : 10 par jour au plus');

-- ================================================================== lecture et accréditations
reset role;
select set_config('tests.code', (select code from public.live_sessions where status = 'open'), true);
select set_config('tests.sid', (select id::text from public.live_sessions where status = 'open'), true);

select tests.as_user('00000000-0000-4000-8000-00000000000a');
select ok(tests.can(current_setting('tests.sid')::uuid), 'canal : le propriétaire y accède');
select is(private.can_access_stand('stand:pas-un-uuid'), false, 'canal : sujet mal formé');
select is(private.can_access_stand('autre:' || current_setting('tests.sid')), false, 'canal : mauvais préfixe');
select is(private.can_access_stand('stand:' || gen_random_uuid()::text), false, 'canal : session inconnue');
select is(private.can_access_stand(null), false, 'canal : sujet nul');

select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is(tests.can(current_setting('tests.sid')::uuid), false, 'canal : un non-membre n''y accède pas');
select is((select count(*)::int from public.live_sessions), 0, 'un non-membre ne lit pas la session');

-- ================================================================== rejoindre
select is((select count(*)::int from public.join_live_session('ZZZZZZ')), 0, 'code inconnu : aucune ligne');
select is((select count(*)::int from public.join_live_session('')), 0, 'code vide : aucune ligne');
select set_config('tests.j', (select to_jsonb(j)::text from public.join_live_session('  ' || lower(current_setting('tests.code')) || ' ') j), true);
select is(current_setting('tests.j')::jsonb ->> 'topic', 'stand:' || current_setting('tests.sid'),
          'rejoindre : insensible à la casse et aux espaces');
select is(current_setting('tests.j')::jsonb ->> 'owner_username', 'Ann', 'rejoindre : pseudo du propriétaire');
select ok(tests.can(current_setting('tests.sid')::uuid), 'canal : un membre y accède');
select is((select count(*)::int from public.live_sessions), 1, 'un membre lit la session');
select is((select count(*)::int from public.live_session_members), 1, 'un membre ne lit que sa propre ligne');
select is((select count(*)::int from public.join_live_session(current_setting('tests.code'))), 1,
          'rejoindre deux fois : sans effet, sans erreur');

select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is((select count(*)::int from public.live_session_members), 1, 'le propriétaire voit ses membres');
select is((select count(*)::int from public.join_live_session(current_setting('tests.code'))), 1,
          'le propriétaire peut rejoindre sa propre session');
select is((select count(*)::int from public.live_session_members), 1, 'mais ne s''ajoute pas comme membre');

select tests.as_user('00000000-0000-4000-8000-00000000000c');
select is(tests.can(current_setting('tests.sid')::uuid), false, 'canal : un tiers n''y accède pas');
select is((select count(*)::int from public.live_session_members), 0, 'un tiers ne voit aucun membre');

-- session pleine
reset role;
update public.live_sessions set max_members = 1 where id = current_setting('tests.sid')::uuid;
select tests.as_user('00000000-0000-4000-8000-00000000000c');
select throws_ok($$select * from public.join_live_session(current_setting('tests.code'))$$, 'P0001', 'full',
  'session pleine : full');
reset role;
update public.live_sessions set max_members = 5 where id = current_setting('tests.sid')::uuid;

-- anti force brute : 10 échecs par heure
select tests.as_user('00000000-0000-4000-8000-00000000000d');
select is((select count(*)::int from generate_series(1, 9) g, lateral public.join_live_session('ZZZZZ' || g)), 0,
          '9 essais ratés : toujours des lignes vides');
select is((select count(*)::int from public.join_live_session('YYYYYY')), 0, 'le 10e essai raté passe encore');
select throws_ok($$select * from public.join_live_session('XXXXXX')$$, 'P0001', 'rate_limited', 'puis : rate_limited');
select throws_ok($$select * from public.join_live_session(current_setting('tests.code'))$$, 'P0001', 'rate_limited',
  'rate_limited même avec le bon code (bloqué pour l''heure)');

-- ================================================================== départ, exclusion, fin
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select lives_ok($$select public.leave_live_session(current_setting('tests.sid')::uuid)$$, 'un membre quitte');
select is(tests.can(current_setting('tests.sid')::uuid), false, 'canal : plus d''accès après avoir quitté');
select count(*) from public.join_live_session(current_setting('tests.code'));
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok($$select public.kick_live_member(current_setting('tests.sid')::uuid, '00000000-0000-4000-8000-00000000000d')$$,
  'P0001', 'not_found', 'exclusion : pas membre');
select lives_ok($$select public.kick_live_member(current_setting('tests.sid')::uuid, '00000000-0000-4000-8000-00000000000b')$$,
  'le propriétaire exclut un membre');
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is(tests.can(current_setting('tests.sid')::uuid), false, 'canal : plus d''accès après exclusion');
select throws_ok($$select public.kick_live_member(current_setting('tests.sid')::uuid, '00000000-0000-4000-8000-00000000000b')$$,
  'P0001', 'not_found', 'exclusion : réservée au propriétaire');
select throws_ok($$select public.end_live_session(current_setting('tests.sid')::uuid)$$, 'P0001', 'not_found',
  'fin : réservée au propriétaire');
select count(*) from public.join_live_session(current_setting('tests.code'));
select ok(tests.can(current_setting('tests.sid')::uuid), 'B est de nouveau membre');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select lives_ok($$select public.end_live_session(current_setting('tests.sid')::uuid)$$, 'le propriétaire termine la session');
select is(tests.can(current_setting('tests.sid')::uuid), false, 'canal : fermé une fois la session terminée (propriétaire)');
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is(tests.can(current_setting('tests.sid')::uuid), false, 'canal : fermé une fois la session terminée (membre)');
select is((select count(*)::int from public.join_live_session(current_setting('tests.code'))), 0,
          'un code de session terminée ne rejoint plus rien');

-- ================================================================== expiration
reset role;
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select set_config('tests.sid2', (select id::text from public.create_live_session()), true);
reset role;
update public.live_sessions set expires_at = now() - interval '1 minute' where id = current_setting('tests.sid2')::uuid;
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is(tests.can(current_setting('tests.sid2')::uuid), false, 'canal : fermé à l''expiration');
reset role;
select is(private.expire_live_sessions() ->> 'ended', '1', 'entretien : la session expirée est terminée');
update public.live_sessions set ended_at = now() - interval '8 days';
select is(private.expire_live_sessions() ->> 'deleted', '3', 'entretien : les sessions terminées depuis 7 jours sont supprimées');

-- ================================================================== blocage et droits
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select set_config('tests.code3', (select code from public.create_live_session()), true);
select tests.as_user('00000000-0000-4000-8000-00000000000c');
select is((select count(*)::int from public.join_live_session(current_setting('tests.code3'))), 1, 'C rejoint');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select public.block_user('00000000-0000-4000-8000-00000000000c');
select is((select count(*)::int from public.live_session_members), 0, 'bloquer retire l''autre de mes sessions en direct');
select tests.as_user('00000000-0000-4000-8000-00000000000c');
select is((select count(*)::int from public.join_live_session(current_setting('tests.code3'))), 0,
          'un utilisateur bloqué ne rejoint plus (même réponse qu''un code inconnu)');

select throws_ok($$insert into public.live_sessions (owner_id, code) values ('00000000-0000-4000-8000-00000000000c', 'ABCDEF')$$,
  '42501', null, 'live_sessions : insertion directe refusée');
select throws_ok($$insert into public.live_session_members (live_session_id, user_id)
  values (gen_random_uuid(), '00000000-0000-4000-8000-00000000000c')$$, '42501', null, 'membres : insertion directe refusée');
select tests.as_anon();
select throws_ok($$select * from public.join_live_session('ABCDEF')$$, '42501', null, 'anon : join refusé');
select throws_ok($$select * from public.live_sessions$$, '42501', null, 'anon : live_sessions illisible');
select throws_ok($$select * from public.create_live_session()$$, '42501', null, 'anon : create refusé');

select * from finish();
rollback;
