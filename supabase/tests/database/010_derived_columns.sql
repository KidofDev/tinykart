-- Colonnes typées dérivées du JSON v1 (tracks, karts, sessions, laps), privilèges de colonnes,
-- quotas. Un JSON illisible donne NULL, jamais une erreur.
begin;

select plan(42);

create schema tests;
grant usage on schema tests to anon, authenticated;

create function tests.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('role', 'authenticated', true);
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'a@test.local'),
  ('00000000-0000-4000-8000-00000000000b', 'b@test.local');

select tests.as_user('00000000-0000-4000-8000-00000000000a');

-- ------------------------------------------------------------------ circuit lisible
select public.sync_upsert('track', 'spa', $j$
  {"id":"spa","name":"  Spa Kart  ","country":"be","city":"Stavelot","source":"user","direction":1,
   "lengthM":1250,"publicTrackId":"AAAAAAAA-0000-4000-8000-000000000001",
   "start":{"a":{"lat":50.4372,"lon":5.9714},"b":{"lat":50.4373,"lon":5.9716}},
   "splits":[{"a":{"lat":50.4380,"lon":5.9720},"b":{"lat":50.4381,"lon":5.9722}},
             {"a":{"lat":50.4390,"lon":5.9730},"b":{"lat":50.4391,"lon":5.9732}}],
   "outline":[{"lat":50.4372,"lon":5.9714},{"lat":50.4380,"lon":5.9720},{"lat":50.4390,"lon":5.9730}]}
$j$, 10);

select is((select name from public.tracks where id = 'spa'), 'Spa Kart', 'circuit : nom nettoyé');
select is((select country::text from public.tracks where id = 'spa'), 'BE', 'circuit : pays en majuscules');
select is((select length_m from public.tracks where id = 'spa'), 1250::real, 'circuit : longueur');
select is((select direction from public.tracks where id = 'spa'), 1::smallint, 'circuit : sens');
select is((select public_track_id from public.tracks where id = 'spa'),
          'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'circuit : lien vers le catalogue');
select is((select extensions.st_astext(start_line::extensions.geometry) from public.tracks where id = 'spa'),
          'LINESTRING(5.9714 50.4372,5.9716 50.4373)', 'circuit : ligne d''arrivée (lon lat)');
select is((select extensions.st_numgeometries(split_lines::extensions.geometry) from public.tracks where id = 'spa'),
          2, 'circuit : deux portes intermédiaires');
select is((select extensions.st_astext(extensions.st_geometryn(split_lines::extensions.geometry, 2))
           from public.tracks where id = 'spa'),
          'LINESTRING(5.973 50.439,5.9732 50.4391)', 'circuit : portes dans l''ordre');
select is((select extensions.st_numpoints(outline::extensions.geometry) from public.tracks where id = 'spa'),
          3, 'circuit : tracé');
select is((select extensions.st_astext(anchor::extensions.geometry, 6) from public.tracks where id = 'spa'),
          'POINT(5.9715 50.43725)', 'circuit : repère = milieu de la ligne d''arrivée');

-- ------------------------------------------------------------------ circuit illisible
select lives_ok($j$select public.sync_upsert('track', 'bad', '{"name":42,"country":"Belgium","city":null,"source":"other","direction":7,"lengthM":"abc","publicTrackId":"nope","start":{"a":{"lat":"x"}},"splits":"no","outline":[{"lat":999,"lon":0},{"lat":1,"lon":1}]}', 10)$j$,
  'circuit illisible : aucune erreur');
select is((select row(country, source, direction, length_m, public_track_id)::text from public.tracks where id = 'bad'),
          '(,,,,)', 'circuit illisible : champs typés NULL');
select ok((select start_line is null and split_lines is null and outline is null and anchor is null
           from public.tracks where id = 'bad'), 'circuit illisible : géométries NULL');
select lives_ok($j$select public.sync_upsert('track', 'arr', '[1,2,3]', 10)$j$, 'données non objet : aucune erreur');
select is((select name from public.tracks where id = 'arr'), null, 'données non objet : nom NULL');

-- une valeur écrite par le client est écrasée par la projection
update public.tracks set name = 'piraté' where id = 'spa';
select is((select name from public.tracks where id = 'spa'), 'Spa Kart', 'colonne dérivée recalculée à chaque écriture');

-- ------------------------------------------------------------------ karts
select public.sync_upsert('kart', 'k-rent', '{"name":"Loc 12","kind":"rental","kartType":"twoStroke","rentalNumber":" 12 ","centerTrackId":"aaaaaaaa-0000-4000-8000-000000000001"}', 10);
select public.sync_upsert('kart', 'k-own', '{"name":"Mon kart","kartType":"electric","rentalNumber":"9"}', 10);
select is((select row(kind, kart_type, rental_number, center_track_id)::text from public.karts where id = 'k-rent'),
          '(rental,rental,12,aaaaaaaa-0000-4000-8000-000000000001)', 'kart de location : type forcé, numéro nettoyé');
select is((select row(name, kind, kart_type, rental_number)::text from public.karts where id = 'k-own'),
          '("Mon kart",owned,electric,)', 'kart possédé : pas de numéro de location');

-- ------------------------------------------------------------------ sessions
select public.sync_upsert('session', 's-ok', $j$
  {"trackId":"spa","startedAt":1700000000000,"laps":[],
   "summary":{"name":"Dimanche","endedAt":1700003600000,"source":"phone","lapCount":3,"bestLapMs":51234.6,
              "theoreticalBestMs":50000,"consistency":88.5,
              "setup":{"kartId":"k-own","weather":"damp","airTempC":18,"trackTempC":25.5,"notes":"gomme usée"}}}
$j$, 10);
select is((select row(name, source, lap_count, best_lap_ms, theoretical_best_ms, consistency)::text
           from public.sessions where id = 's-ok'),
          '(Dimanche,phone,3,51235,50000,88.5)', 'session : résumé projeté, temps arrondi à la ms');
select is((select row(kart_id, weather, air_temp_c, track_temp_c, notes)::text from public.sessions where id = 's-ok'),
          '(k-own,damp,18,25.5,"gomme usée")', 'session : réglage projeté');
select is((select started_on from public.sessions where id = 's-ok'),
          timestamptz '2023-11-14 22:13:20+00', 'session : date de départ');
select is((select ended_at from public.sessions where id = 's-ok'), 1700003600000::bigint, 'session : fin');

select lives_ok($j$select public.sync_upsert('session', 's-bad', '{"startedAt":"hier","summary":{"bestLapMs":"vite","lapCount":99999,"consistency":500,"source":"x","setup":{"weather":"snow","airTempC":500}}}', 10)$j$,
  'session illisible : aucune erreur');
select is((select row(source, lap_count, best_lap_ms, consistency, weather, air_temp_c)::text
           from public.sessions where id = 's-bad'),
          '(,,,,,)', 'session illisible : champs typés NULL');

-- ------------------------------------------------------------------ tours
select public.sync_upsert('session', 's-laps', $j$
  {"startedAt":5,"summary":{},"laps":[
    {"n":1,"timeMs":51234.6,"distanceM":1200,"sectorMs":[20000.2,null,31000],"maxSpeed":25.5,"minSpeed":8,
     "valid":true,"startT":1000.5,"endT":52235.1,"fixRange":[10,20]},
    {"n":2,"timeMs":"x","valid":"yes","sectorMs":"no"},
    {"n":"3","timeMs":0},
    {"n":0,"timeMs":50000},
    "pas un objet"]}
$j$, 10);
select is((select row(time_ms, distance_m, sector_ms, max_speed, valid, start_t, end_t, fix_start, fix_end)::text
           from public.laps where session_id = 's-laps' and n = 1),
          '(51235,1200,"{20000,NULL,31000}",25.5,t,1000.5,52235.1,10,20)', 'tour : projection complète');
select is((select row(time_ms, sector_ms, valid)::text from public.laps where session_id = 's-laps' and n = 2),
          '(,,f)', 'tour illisible : temps NULL, non valide');
select is((select time_ms from public.laps where session_id = 's-laps' and n = 3), null, 'tour : temps nul refusé (NULL)');
select is((select count(*)::int from public.laps where session_id = 's-laps'), 3,
          'tours : numéro hors 1..1000 et éléments non objet ignorés');

-- ------------------------------------------------------------------ privilèges de colonnes
select throws_ok($$update public.profiles set is_public = true where id = '00000000-0000-4000-8000-00000000000a'$$,
  '42501', null, 'profil public : changement direct refusé');
select throws_ok($$update public.profiles set username = 'pirate' where id = '00000000-0000-4000-8000-00000000000a'$$,
  '42501', null, 'pseudo : changement direct refusé');
select throws_ok($$update public.profiles set avatar_path = 'x' where id = '00000000-0000-4000-8000-00000000000a'$$,
  '42501', null, 'avatar : changement direct refusé');
select throws_ok($$update public.sessions set trace_sha256 = repeat('a', 64) where id = 's-ok'$$,
  '42501', null, 'trace : empreinte non modifiable par le client');
select throws_ok($$update public.sessions set trace_path = 'x' where id = 's-ok'$$,
  '42501', null, 'trace : chemin non modifiable par le client');
select throws_ok($$insert into public.sessions (user_id, id, started_at, summary, updated_at, trace_bytes)
  values ('00000000-0000-4000-8000-00000000000a', 'forge', 1, '{}', 1, 100)$$,
  '42501', null, 'trace : insertion directe refusée');
select lives_ok($$update public.profiles set first_name = 'Alice', language = 'fr' where id = '00000000-0000-4000-8000-00000000000a'$$,
  'profil : colonnes ordinaires modifiables');
select throws_ok($$update public.profiles set language = 'de' where id = '00000000-0000-4000-8000-00000000000a'$$,
  '23514', null, 'profil : langue inconnue refusée');
select throws_ok('truncate public.tracks', '42501', null, 'TRUNCATE refusé aux clients');

-- ------------------------------------------------------------------ quotas
reset role;
insert into public.karts (user_id, id, data, updated_at)
  select '00000000-0000-4000-8000-00000000000b', 'q' || g, '{}', 1 from generate_series(1, 100) g;
select is((select count(*)::int from public.karts where user_id = '00000000-0000-4000-8000-00000000000b'),
          100, 'quota : 100 karts vivants atteints');
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select throws_ok($$select public.sync_upsert('kart', 'q101', '{}', 5)$$, 'P0001', 'quota_exceeded',
  'quota : le 101e kart est refusé');
select lives_ok($$select public.sync_upsert('kart', 'q1', '{"name":"modifié"}', 5)$$,
  'quota : une ligne existante reste modifiable');
select lives_ok($$select public.sync_upsert('kart', 'q2', '{}', 5, 5)$$,
  'quota : une tombe passe toujours');
select lives_ok($$select public.sync_upsert('kart', 'q101', '{}', 6)$$,
  'quota : une place libérée par une tombe permet un nouvel ajout');

select * from finish();
rollback;
