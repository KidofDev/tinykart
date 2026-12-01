-- v1 : contrat de l'app publiée (RLS des 6 tables, sync_upsert, delete_my_account).
-- Doit rester vert après toutes les migrations v2 : il vérifie le comportement, pas la forme.
-- Passe à l'identique dans le harnais PGlite (npm run test:db) et dans `supabase test db`.
begin;

select plan(54);

-- ------------------------------------------------------------------ aides (annulées par le rollback)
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

-- nombre de lignes de `tbl` qui appartiennent à `owner` (vu avec le rôle courant)
create function tests.n_of(tbl text, owner uuid) returns bigint language plpgsql as $$
declare r bigint;
begin
  execute format('select count(*) from public.%I where %I = $1',
                 tbl, case when tbl = 'profiles' then 'id' else 'user_id' end) into r using owner;
  return r;
end $$;

-- exécute une instruction DML et renvoie le nombre de lignes touchées
create function tests.dml(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;

-- ------------------------------------------------------------------ deux pilotes
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'a@test.local'),
  ('00000000-0000-4000-8000-00000000000b', 'b@test.local');

select is((select count(*)::int from public.profiles
           where id in ('00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b')),
          2, 'une ligne profil est créée à l''inscription');

select tests.as_user('00000000-0000-4000-8000-00000000000a');
select public.sync_upsert('profile', 'me', '{"firstName":"Alice","units":"kmh"}', 10);
select public.sync_upsert('track', 't1', '{"name":"Piste A"}', 10);
select public.sync_upsert('kart', 'k1', '{"name":"Kart A"}', 10);
select public.sync_upsert('session', 's1',
  '{"trackId":"t1","startedAt":1000,"summary":{"name":"Session A"},"fixesGz":"H4sI-fixes","laps":[{"n":1,"timeMs":51000},{"n":2,"timeMs":50500}],"setup":{"notes":"A"}}', 10);
reset role;

-- ------------------------------------------------------------------ RLS activée partout
select is((select count(*)::int from pg_class
           where oid = any (array['public.profiles', 'public.tracks', 'public.sessions',
                                  'public.laps', 'public.setups', 'public.karts']::regclass[])
             and relrowsecurity),
          6, 'RLS activée sur les 6 tables v1');

-- ------------------------------------------------------------------ A voit ses données
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is(tests.n_of('profiles', '00000000-0000-4000-8000-00000000000a'), 1::bigint, 'A lit son profil');
select is(tests.n_of('tracks', '00000000-0000-4000-8000-00000000000a'), 1::bigint, 'A lit ses circuits');
select is(tests.n_of('karts', '00000000-0000-4000-8000-00000000000a'), 1::bigint, 'A lit ses karts');
select is(tests.n_of('sessions', '00000000-0000-4000-8000-00000000000a'), 1::bigint, 'A lit ses sessions');
select is(tests.n_of('laps', '00000000-0000-4000-8000-00000000000a'), 2::bigint, 'A lit ses tours');
select is(tests.n_of('setups', '00000000-0000-4000-8000-00000000000a'), 1::bigint, 'A lit ses réglages');

-- ------------------------------------------------------------------ B ne voit rien de A
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is(tests.n_of('profiles', '00000000-0000-4000-8000-00000000000a'), 0::bigint, 'B ne lit pas le profil de A');
select is(tests.n_of('tracks', '00000000-0000-4000-8000-00000000000a'), 0::bigint, 'B ne lit pas les circuits de A');
select is(tests.n_of('karts', '00000000-0000-4000-8000-00000000000a'), 0::bigint, 'B ne lit pas les karts de A');
select is(tests.n_of('sessions', '00000000-0000-4000-8000-00000000000a'), 0::bigint, 'B ne lit pas les sessions de A');
select is(tests.n_of('laps', '00000000-0000-4000-8000-00000000000a'), 0::bigint, 'B ne lit pas les tours de A');
select is(tests.n_of('setups', '00000000-0000-4000-8000-00000000000a'), 0::bigint, 'B ne lit pas les réglages de A');

-- ------------------------------------------------------------------ B n'écrit pas au nom de A
select throws_ok($$insert into public.profiles (id) values ('00000000-0000-4000-8000-00000000000a')$$,
  '42501', null, 'B ne crée pas le profil de A');
select throws_ok($$insert into public.tracks (user_id, id, data, updated_at)
  values ('00000000-0000-4000-8000-00000000000a', 'x', '{}', 1)$$,
  '42501', null, 'B n''insère pas de circuit pour A');
select throws_ok($$insert into public.karts (user_id, id, data, updated_at)
  values ('00000000-0000-4000-8000-00000000000a', 'x', '{}', 1)$$,
  '42501', null, 'B n''insère pas de kart pour A');
select throws_ok($$insert into public.sessions (user_id, id, started_at, summary, updated_at)
  values ('00000000-0000-4000-8000-00000000000a', 'x', 1, '{}', 1)$$,
  '42501', null, 'B n''insère pas de session pour A');
select throws_ok($$insert into public.laps (user_id, session_id, n, data)
  values ('00000000-0000-4000-8000-00000000000a', 's1', 9, '{}')$$,
  '42501', null, 'B n''insère pas de tour pour A');
select throws_ok($$insert into public.setups (user_id, session_id, data, updated_at)
  values ('00000000-0000-4000-8000-00000000000a', 's1', '{}', 1)$$,
  '42501', null, 'B n''insère pas de réglage pour A');

-- ------------------------------------------------------------------ B ne modifie ni ne supprime rien de A
select is(tests.dml($$update public.profiles set updated_at = 999 where id = '00000000-0000-4000-8000-00000000000a'$$),
  0::bigint, 'B ne modifie pas le profil de A');
select is(tests.dml($$update public.tracks set updated_at = 999 where user_id = '00000000-0000-4000-8000-00000000000a'$$),
  0::bigint, 'B ne modifie pas les circuits de A');
select is(tests.dml($$update public.karts set updated_at = 999 where user_id = '00000000-0000-4000-8000-00000000000a'$$),
  0::bigint, 'B ne modifie pas les karts de A');
select is(tests.dml($$update public.sessions set updated_at = 999 where user_id = '00000000-0000-4000-8000-00000000000a'$$),
  0::bigint, 'B ne modifie pas les sessions de A');
select is(tests.dml($$update public.laps set data = '{}' where user_id = '00000000-0000-4000-8000-00000000000a'$$),
  0::bigint, 'B ne modifie pas les tours de A');
select is(tests.dml($$update public.setups set updated_at = 999 where user_id = '00000000-0000-4000-8000-00000000000a'$$),
  0::bigint, 'B ne modifie pas les réglages de A');

select is(tests.dml($$delete from public.profiles where id = '00000000-0000-4000-8000-00000000000a'$$),
  0::bigint, 'B ne supprime pas le profil de A');
select is(tests.dml($$delete from public.tracks where user_id = '00000000-0000-4000-8000-00000000000a'$$),
  0::bigint, 'B ne supprime pas les circuits de A');
select is(tests.dml($$delete from public.karts where user_id = '00000000-0000-4000-8000-00000000000a'$$),
  0::bigint, 'B ne supprime pas les karts de A');
select is(tests.dml($$delete from public.sessions where user_id = '00000000-0000-4000-8000-00000000000a'$$),
  0::bigint, 'B ne supprime pas les sessions de A');
select is(tests.dml($$delete from public.laps where user_id = '00000000-0000-4000-8000-00000000000a'$$),
  0::bigint, 'B ne supprime pas les tours de A');
select is(tests.dml($$delete from public.setups where user_id = '00000000-0000-4000-8000-00000000000a'$$),
  0::bigint, 'B ne supprime pas les réglages de A');

-- ------------------------------------------------------------------ anon n'obtient rien
select tests.as_anon();
select throws_ok('select count(*) from public.profiles', '42501', null, 'anon ne lit pas profiles');
select throws_ok('select count(*) from public.tracks', '42501', null, 'anon ne lit pas tracks');
select throws_ok('select count(*) from public.karts', '42501', null, 'anon ne lit pas karts');
select throws_ok('select count(*) from public.sessions', '42501', null, 'anon ne lit pas sessions');
select throws_ok('select count(*) from public.laps', '42501', null, 'anon ne lit pas laps');
select throws_ok('select count(*) from public.setups', '42501', null, 'anon ne lit pas setups');
select throws_ok($$select public.sync_upsert('track', 'x', '{}', 1)$$, '42501', null,
  'anon n''appelle pas sync_upsert');
select throws_ok('select public.delete_my_account()', '42501', null,
  'anon n''appelle pas delete_my_account');

-- ------------------------------------------------------------------ sync_upsert : dernier modifié gagne
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is(tests.dml($$update public.tracks set updated_at = 10 where user_id = '00000000-0000-4000-8000-00000000000a'$$),
  1::bigint, 'A modifie son propre circuit');
select is(public.sync_upsert('track', 't1', '{"name":"égal"}', 10), false, 'même version : ignorée');
select is(public.sync_upsert('track', 't1', '{"name":"ancien"}', 5), false, 'version plus ancienne : ignorée');
select is(public.sync_upsert('track', 't1', '{"name":"récent"}', 20), true, 'version plus récente : appliquée');
select is((select data ->> 'name' from public.tracks where id = 't1'), 'récent', 'le contenu est celui de la version récente');

-- ------------------------------------------------------------------ tombes : le contenu est effacé
select public.sync_upsert('track', 't1', '{"name":"secret"}', 30, 30);
select is((select data from public.tracks where id = 't1'), '{}'::jsonb, 'une tombe de circuit n''a plus de contenu');
select public.sync_upsert('session', 's1', '{"trackId":"t1","startedAt":1000,"summary":{}}', 30, 30);
select is((select count(*)::int from public.laps where session_id = 's1'), 0, 'une tombe de session supprime ses tours');
select is((select fixes_gz from public.sessions where id = 's1'), null, 'une tombe de session supprime la trace v1');

-- ------------------------------------------------------------------ garde-fous
select tests.as_user(null);
select throws_ok($$select public.sync_upsert('track', 'x', '{}', 1)$$, '28000', null,
  'sans identité, sync_upsert est refusée');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok(format($$select public.sync_upsert('track', %L, '{}', 1)$$, repeat('x', 65)),
  '22023', null, 'identifiant de plus de 64 caractères refusé');
select throws_ok($$select public.sync_upsert('nope', 'x', '{}', 1)$$, '22023', null, 'entité inconnue refusée');

-- ------------------------------------------------------------------ suppression de compte
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select public.delete_my_account();
reset role;
select is((select count(*)::int from auth.users where id = '00000000-0000-4000-8000-00000000000b'),
          0, 'delete_my_account supprime l''utilisateur appelant');
select is((select count(*)::int from public.profiles where id = '00000000-0000-4000-8000-00000000000b'),
          0, 'son profil disparaît en cascade');
select is((select count(*)::int from auth.users where id = '00000000-0000-4000-8000-00000000000a'),
          1, 'les autres utilisateurs ne sont pas touchés');

select * from finish();
rollback;
