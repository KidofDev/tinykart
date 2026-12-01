-- Non-régression de l'audit de sécurité (docs/backend/SECURITY.md) : S1, S2, S3, S8, S11, et les
-- trous de couverture S13 (devices, setup_presets, private.*, update/delete directs, anon).
begin;

select plan(75);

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

create function tests.dml(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'a@test.local'),
  ('00000000-0000-4000-8000-00000000000b', 'b@test.local'),
  ('00000000-0000-4000-8000-00000000000c', 'c@test.local');
update public.profiles set username = 'Ann', is_public = true where id = '00000000-0000-4000-8000-00000000000a';
update public.profiles set username = 'Bob', is_public = true where id = '00000000-0000-4000-8000-00000000000b';

-- ================================================================== S13 : devices et setup_presets
select tests.as_user('00000000-0000-4000-8000-00000000000a');
insert into public.devices (id, serial, updated_at) values ('dddddddd-0000-4000-8000-000000000001', 'SN-A', 1);
insert into public.setup_presets (id, name, updated_at) values ('eeeeeeee-0000-4000-8000-000000000001', 'Pluie', 1);
select is((select count(*)::int from public.devices), 1, 'A lit son boîtier');
select is((select count(*)::int from public.setup_presets), 1, 'A lit son préréglage');

select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is((select count(*)::int from public.devices), 0, 'B ne lit pas le boîtier de A');
select is((select count(*)::int from public.setup_presets), 0, 'B ne lit pas le préréglage de A');
select throws_ok($$insert into public.devices (user_id, id, serial, updated_at)
  values ('00000000-0000-4000-8000-00000000000a', 'dddddddd-0000-4000-8000-000000000002', 'X', 1)$$,
  '42501', null, 'B n''insère pas de boîtier pour A');
select throws_ok($$insert into public.setup_presets (user_id, id, name, updated_at)
  values ('00000000-0000-4000-8000-00000000000a', 'eeeeeeee-0000-4000-8000-000000000002', 'X', 1)$$,
  '42501', null, 'B n''insère pas de préréglage pour A');
select is(tests.dml($$update public.devices set name = 'piraté'$$), 0::bigint, 'B ne modifie pas le boîtier de A');
select is(tests.dml($$update public.setup_presets set name = 'piraté'$$), 0::bigint, 'B ne modifie pas le préréglage de A');
select is(tests.dml($$delete from public.devices$$), 0::bigint, 'B ne supprime pas le boîtier de A');
select is(tests.dml($$delete from public.setup_presets$$), 0::bigint, 'B ne supprime pas le préréglage de A');

select tests.as_anon();
select throws_ok('select * from public.devices', '42501', null, 'anon : devices illisible');
select throws_ok('select * from public.setup_presets', '42501', null, 'anon : setup_presets illisible');
select throws_ok('select * from public.lap_verifications', '42501', null, 'anon : lap_verifications illisible');
select throws_ok('select * from public.live_session_members', '42501', null, 'anon : live_session_members illisible');
select throws_ok('select * from public.friendships', '42501', null, 'anon : friendships illisible');
select throws_ok('select * from public.live_sessions', '42501', null, 'anon : live_sessions illisible');

-- ================================================================== S13 : schéma private
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok('select * from private.rate_limits', '42501', null, 'private.rate_limits illisible (authenticated)');
select throws_ok('select * from private.storage_deletions', '42501', null, 'private.storage_deletions illisible');
select throws_ok('select * from private.usage_snapshots', '42501', null, 'private.usage_snapshots illisible');
select throws_ok('select * from private.leaderboard_best', '42501', null, 'private.leaderboard_best illisible');
select throws_ok($$insert into private.rate_limits (user_id, action, window_start, hits)
  values ('00000000-0000-4000-8000-00000000000a', 'x', now(), 1)$$, '42501', null, 'private.rate_limits : pas d''écriture');
select throws_ok($$select private.rebuild_leaderboard()$$, '42501', null, 'private.rebuild_leaderboard non exécutable');
select throws_ok($$select private.record_verifications('00000000-0000-4000-8000-00000000000a', 's', '[]')$$,
  '42501', null, 'private.record_verifications non exécutable');
select throws_ok($$select private.expire_live_sessions()$$, '42501', null, 'private.expire_live_sessions non exécutable');
select tests.as_anon();
select throws_ok('select * from private.rate_limits', '42501', null, 'private.rate_limits illisible (anon)');
select throws_ok('select * from private.storage_deletions', '42501', null, 'private.storage_deletions illisible (anon)');
select throws_ok('select * from private.usage_snapshots', '42501', null, 'private.usage_snapshots illisible (anon)');
select throws_ok('select * from private.leaderboard_best', '42501', null, 'private.leaderboard_best illisible (anon)');

-- ================================================================== S13 : update / delete directs
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok($$update public.lap_verifications set status = 'verified'$$, '42501', null, 'lap_verifications : update direct refusé');
select throws_ok($$delete from public.lap_verifications$$, '42501', null, 'lap_verifications : delete direct refusé');
select throws_ok($$update public.friendships set status = 'accepted'$$, '42501', null, 'friendships : update direct refusé');
select throws_ok($$delete from public.friendships$$, '42501', null, 'friendships : delete direct refusé');
select throws_ok($$update public.live_sessions set max_members = 10$$, '42501', null, 'live_sessions : update direct refusé');
select throws_ok($$delete from public.live_sessions$$, '42501', null, 'live_sessions : delete direct refusé');
select throws_ok($$update public.live_session_members set user_id = user_id$$, '42501', null, 'live_session_members : update direct refusé');
select throws_ok($$delete from public.live_session_members$$, '42501', null, 'live_session_members : delete direct refusé');

-- ================================================================== S1 : blobs v1
select throws_ok($$update public.sessions set fixes_gz = 'x'$$, '42501', null, 'S1 : fixes_gz non modifiable directement');
select throws_ok($$update public.sessions set imu_gz = 'x'$$, '42501', null, 'S1 : imu_gz non modifiable directement');
select throws_ok($$insert into public.sessions (user_id, id, started_at, summary, updated_at, fixes_gz)
  values ('00000000-0000-4000-8000-00000000000a', 's-direct', 1, '{}', 1, 'x')$$,
  '42501', null, 'S1 : fixes_gz non insérable directement');
select lives_ok($$select public.sync_upsert('session', 's-v1', '{"startedAt":1,"summary":{},"fixesGz":"H4sI-ok","imuGz":"H4sI-imu"}', 10)$$,
  'S1 : le chemin v1 (sync_upsert) écrit toujours les blobs');
reset role;
select is((select row(fixes_gz, imu_gz)::text from public.sessions where id = 's-v1'), '(H4sI-ok,H4sI-imu)', 'S1 : blobs v1 stockés');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok(format($$select public.sync_upsert('session', 's-big', '{"startedAt":1,"summary":{},"fixesGz":"%s"}', 10)$$, repeat('a', 2000001)),
  'P0001', 'too_large', 'S1 : un blob de plus de 2 M caractères est refusé');
select is((select count(*)::int from public.sessions where id = 's-big'), 0, 'S1 : et la session n''est pas créée');
select lives_ok(format($$select public.sync_upsert('session', 's-edge', '{"startedAt":1,"summary":{},"fixesGz":"%s"}', 10)$$, repeat('a', 2000000)),
  'S1 : 2 M caractères pile passent');

reset role;
insert into public.sessions (user_id, id, started_at, summary, updated_at, fixes_gz)
  select '00000000-0000-4000-8000-00000000000b', 'bulk' || g, 1, '{}', 1, repeat('b', 2000000) from generate_series(1, 20) g;
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select throws_ok(format($$select public.sync_upsert('session', 's-over', '{"startedAt":1,"summary":{},"fixesGz":"%s"}', 10)$$, repeat('c', 2000000)),
  'P0001', 'quota_exceeded', 'S1 : quota d''octets v1 par utilisateur (40 Mo)');
select lives_ok($$select public.sync_upsert('session', 's-small', '{"startedAt":1,"summary":{},"fixesGz":"petit"}', 10)$$,
  'S1 : sous le quota, un petit blob passe encore');
select lives_ok($$select public.sync_upsert('session', 'bulk1', '{"startedAt":1,"summary":{}}', 99, 99)$$,
  'S1 : une tombe libère le quota');
select lives_ok(format($$select public.sync_upsert('session', 's-after', '{"startedAt":1,"summary":{},"fixesGz":"%s"}', 10)$$, repeat('c', 1900000)),
  'S1 : après la tombe, un gros blob rentre');

-- ================================================================== S2 : un blocage tient
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select public.block_user('00000000-0000-4000-8000-00000000000a');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select lives_ok($$select public.block_user('00000000-0000-4000-8000-00000000000b')$$, 'S2 : A bloque à son tour (sans effet)');
select lives_ok($$select public.unblock_user('00000000-0000-4000-8000-00000000000b')$$, 'S2 : A « débloque » (sans effet)');
reset role;
select is((select blocked_by from public.friendships), '00000000-0000-4000-8000-00000000000b'::uuid,
          'S2 : le blocage posé par B tient toujours');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok($$select public.request_friend('Bob')$$, 'P0001', 'not_found', 'S2 : A ne peut toujours pas demander B en ami');
select is((select count(*)::int from public.friendships), 0, 'S2 : A ne voit pas le blocage de B');
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is((select count(*)::int from public.friendships where blocked_by = '00000000-0000-4000-8000-00000000000b'), 1,
          'S2 : B voit son blocage');
select public.unblock_user('00000000-0000-4000-8000-00000000000a');
select is((select count(*)::int from public.friendships), 0, 'S2 : B peut lever son propre blocage');

-- le premier à bloquer reste le « bloqueur »
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select public.block_user('00000000-0000-4000-8000-00000000000b');
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select public.block_user('00000000-0000-4000-8000-00000000000a');
reset role;
select is((select blocked_by from public.friendships), '00000000-0000-4000-8000-00000000000a'::uuid,
          'S2 : le second blocage n''écrase pas le premier');
delete from public.friendships;
-- un blocage remplace bien une demande ou une amitié
insert into public.friendships (user_low, user_high, requested_by, status)
  values ('00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b',
          '00000000-0000-4000-8000-00000000000a', 'accepted');
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select public.block_user('00000000-0000-4000-8000-00000000000a');
reset role;
select is((select row(status, blocked_by)::text from public.friendships), '(blocked,00000000-0000-4000-8000-00000000000b)',
          'S2 : bloquer un ami le transforme en blocage');

-- ================================================================== S3 : quota à l'update
reset role;
insert into public.karts (user_id, id, data, updated_at)
  select '00000000-0000-4000-8000-00000000000c', 'live' || g, '{}', 1 from generate_series(1, 100) g;
insert into public.karts (user_id, id, data, updated_at, deleted_at)
  values ('00000000-0000-4000-8000-00000000000c', 'dead1', '{}', 1, 1);
select tests.as_user('00000000-0000-4000-8000-00000000000c');
select throws_ok($$update public.karts set deleted_at = null where id = 'dead1'$$, 'P0001', 'quota_exceeded',
  'S3 : ressusciter une tombe par UPDATE respecte le quota');
select throws_ok($$select public.sync_upsert('kart', 'dead1', '{"name":"revenu"}', 5)$$, 'P0001', 'quota_exceeded',
  'S3 : ressusciter une tombe par sync_upsert respecte le quota');
select is((select deleted_at from public.karts where id = 'dead1'), 1::bigint, 'S3 : la tombe est restée une tombe');
-- libérer une place permet ensuite de ressusciter
select lives_ok($$select public.sync_upsert('kart', 'live1', '{}', 5, 5)$$, 'S3 : supprimer un kart vivant libère une place');
select lives_ok($$update public.karts set deleted_at = null where id = 'dead1'$$, 'S3 : puis la résurrection passe');
-- plafond total (tombes comprises) : 2 × le quota
reset role;
insert into public.karts (user_id, id, data, updated_at, deleted_at)
  select '00000000-0000-4000-8000-00000000000c', 'tomb' || g, '{}', 1, 1 from generate_series(1, 99) g;
select is((select count(*)::int from public.karts where user_id = '00000000-0000-4000-8000-00000000000c'), 200,
          'S3 : 200 lignes au total (100 vivantes + 100 tombes)');
select tests.as_user('00000000-0000-4000-8000-00000000000c');
select throws_ok($$select public.sync_upsert('kart', 'one-more-tomb', '{}', 5, 5)$$, 'P0001', 'quota_exceeded',
  'S3 : une 201e ligne, même une tombe, est refusée');
select throws_ok($$select public.sync_upsert('kart', 'one-more-live', '{}', 5)$$, 'P0001', 'quota_exceeded',
  'S3 : une nouvelle ligne vivante aussi');
select lives_ok($$select public.sync_upsert('kart', 'live2', '{"name":"édité"}', 50)$$, 'S3 : modifier une ligne existante passe toujours');

-- ================================================================== S8 : publish_track, liste blanche
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select public.sync_upsert('track', 'a-secret', $j$
  {"id":"a-secret","name":"Piste secrète","country":"fr","city":"Lyon","source":"user","direction":1,"lengthM":900,
   "secret":"mot de passe du club","notes":"adresse perso","email":"a@test.local","createdAt":5,"updatedAt":6,
   "start":{"a":{"lat":45.5,"lon":4.5,"note":"x"},"b":{"lat":45.5,"lon":4.5002,"zzz":1}},
   "splits":[{"a":{"lat":45.501,"lon":4.501},"b":{"lat":45.501,"lon":4.5012},"owner":"A"}],
   "outline":[{"lat":45.5,"lon":4.5,"x":1},{"lat":45.502,"lon":4.502,"x":2}]}
$j$, 10);
select set_config('tests.pid', public.publish_track('a-secret') ->> 'public_track_id', true);
reset role;
select is((select array_agg(k order by k) from public.public_tracks, jsonb_object_keys(track) k
           where id = current_setting('tests.pid')::uuid),
          array['city', 'country', 'createdAt', 'direction', 'id', 'lengthM', 'name', 'outline', 'publicTrackId',
                'source', 'splits', 'start', 'updatedAt'],
          'S8 : le circuit public n''a que les clés autorisées');
select is((select (track -> 'start' -> 'a') ?| array['note'] from public.public_tracks where id = current_setting('tests.pid')::uuid),
          false, 'S8 : les portes ne gardent que lat / lon');
select is((select track -> 'outline' -> 0 from public.public_tracks where id = current_setting('tests.pid')::uuid),
          '{"lat": 45.5, "lon": 4.5}'::jsonb, 'S8 : les points du tracé ne gardent que lat / lon');
select is((select track::text like '%secret%' or track::text like '%a@test%' or track::text like '%adresse%'
           from public.public_tracks where id = current_setting('tests.pid')::uuid),
          false, 'S8 : aucun texte libre du pilote dans le catalogue');
select is((select row(track ->> 'name', track ->> 'country', track ->> 'source')::text
           from public.public_tracks where id = current_setting('tests.pid')::uuid),
          '("Piste secrète",FR,imported)', 'S8 : nom, pays en majuscules, source importée');

-- ================================================================== S11 : export des amis
reset role;
delete from public.friendships;
insert into public.friendships (user_low, user_high, requested_by, status, blocked_by) values
  ('00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b',
   '00000000-0000-4000-8000-00000000000b', 'blocked', '00000000-0000-4000-8000-00000000000b'),
  ('00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000c',
   '00000000-0000-4000-8000-00000000000a', 'accepted', null);
select set_config('role', 'service_role', true);
select is((select count(*)::int from public.export_friendships('00000000-0000-4000-8000-00000000000a')), 1,
          'S11 : l''export de A ne révèle pas le blocage posé par B (ami accepté seulement)');
select is((select count(*)::int from public.export_friendships('00000000-0000-4000-8000-00000000000b')), 1,
          'S11 : l''export de B contient son propre blocage');
reset role;
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok($$select * from public.export_friendships('00000000-0000-4000-8000-00000000000a')$$, '42501', null,
  'S11 : export_friendships refusée aux utilisateurs');
select tests.as_anon();
select throws_ok($$select * from public.export_friendships('00000000-0000-4000-8000-00000000000a')$$, '42501', null,
  'S11 : export_friendships refusée à anon');

select * from finish();
rollback;
