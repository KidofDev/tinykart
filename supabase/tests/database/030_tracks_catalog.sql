-- Catalogue de circuits publics : publish_track, lecture réservée, nearest_tracks.
begin;

select plan(38);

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

-- un circuit de test : ligne d'arrivée de ~11 m centrée sur (lat, lon)
create function tests.mk_track(p_name text, p_lat float8, p_lon float8, p_len int default 1200)
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'name', p_name, 'direction', 1, 'lengthM', p_len, 'source', 'user',
    'start', jsonb_build_object('a', jsonb_build_object('lat', p_lat, 'lon', p_lon - 0.00007),
                                'b', jsonb_build_object('lat', p_lat, 'lon', p_lon + 0.00007)),
    'splits', jsonb_build_array(),
    'outline', jsonb_build_array(jsonb_build_object('lat', p_lat, 'lon', p_lon),
                                 jsonb_build_object('lat', p_lat + 0.002, 'lon', p_lon + 0.002)))
$$;

create function tests.publish_more(k int) returns void language plpgsql as $$
declare i int;
begin
  for i in 1..k loop
    perform public.sync_upsert('track', 'a-t' || i, tests.mk_track('Piste ' || i, 40 + i, 5), 10);
    perform public.publish_track('a-t' || i);
  end loop;
end $$;

-- le seed peut avoir rempli le catalogue : les tests partent d'un catalogue vide (annulé par le rollback)
delete from public.public_tracks;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'a@test.local'),
  ('00000000-0000-4000-8000-00000000000b', 'b@test.local');

-- ================================================================== publish_track
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select public.sync_upsert('track', 'a-spa', tests.mk_track('Spa', 50.4372, 5.9714), 10);
select public.sync_upsert('track', 'a-short', tests.mk_track('Trop court', 51.0, 5.0, 100), 10);
select public.sync_upsert('track', 'a-x', tests.mk_track('X', 52.0, 5.0), 10);
select public.sync_upsert('track', 'a-dead', tests.mk_track('Supprimé', 53.0, 5.0), 10, 10);

select throws_ok($$select public.publish_track('inconnu')$$, 'P0001', 'not_found', 'publish : circuit inconnu');
select throws_ok($$select public.publish_track('a-dead')$$, 'P0001', 'not_found', 'publish : circuit supprimé');
select throws_ok($$select public.publish_track('a-short')$$, 'P0001', 'invalid', 'publish : longueur hors 150..5000 m');
select throws_ok($$select public.publish_track('a-x')$$, 'P0001', 'invalid', 'publish : nom d''un seul caractère');

select set_config('tests.pub', public.publish_track('a-spa')::text, true);
select is(current_setting('tests.pub')::jsonb ->> 'status', 'created', 'publish : circuit créé');
select is(public.publish_track('a-spa') ->> 'public_track_id', current_setting('tests.pub')::jsonb ->> 'public_track_id',
          'publish : republier le même circuit renvoie l''existant');
select is(public.publish_track('a-spa') ->> 'status', 'duplicate', 'publish : doublon signalé');

reset role;
select is((select row(name, country, status, geometry_version, created_by, source_track_id)::text from public.public_tracks),
          '(Spa,,public,1,00000000-0000-4000-8000-00000000000a,a-spa)', 'catalogue : ligne créée');
select is((select track ->> 'id' from public.public_tracks), current_setting('tests.pub')::jsonb ->> 'public_track_id',
          'catalogue : le Track téléchargeable porte l''id public');
select is((select track ->> 'source' from public.public_tracks), 'imported', 'catalogue : source « imported »');
select is((select track ->> 'publicTrackId' from public.public_tracks), current_setting('tests.pub')::jsonb ->> 'public_track_id',
          'catalogue : le Track pointe sur lui-même');
select is((select count(*)::int from public.tracks where id = 'a-spa' and public_track_id is null), 1,
          'publish ne modifie pas le circuit personnel (le client le fait)');

-- doublon d'un autre pilote : ligne d'arrivée à ~10 m
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select public.sync_upsert('track', 'b-spa', tests.mk_track('Spa B', 50.43729, 5.97149), 10);
select public.sync_upsert('track', 'b-far', tests.mk_track('Loin', 48.0, 2.0), 10);
select is(public.publish_track('b-spa') ->> 'public_track_id', current_setting('tests.pub')::jsonb ->> 'public_track_id',
          'publish : le circuit d''un autre pilote à 10 m est un doublon');
select is(public.publish_track('b-far') ->> 'status', 'created', 'publish : un circuit éloigné est créé');

-- limite de débit : 5 publications par jour
reset role;
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select lives_ok($$select tests.publish_more(2)$$, 'publish : jusqu''à 5 appels par jour');
select public.sync_upsert('track', 'a-t9', tests.mk_track('Piste 9', 49, 5), 10);
select throws_ok($$select public.publish_track('a-t9')$$, 'P0001', 'rate_limited', 'publish : le 6e appel du jour est refusé');

-- ================================================================== lecture du catalogue
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is((select count(*)::int from public.public_tracks), 4, 'catalogue : lisible par tout utilisateur connecté');
select is((select count(*)::int from (select id, name, country, city, start_line, anchor, track, status, geometry_version
           from public.public_tracks) x), 4, 'catalogue : colonnes publiques lisibles');
select throws_ok('select created_by from public.public_tracks', '42501', null, 'catalogue : created_by illisible');
select throws_ok('select source_track_id from public.public_tracks', '42501', null, 'catalogue : source_track_id illisible');
select throws_ok('select * from public.public_tracks', '42501', null, 'catalogue : select * refusé (colonnes à nommer)');
select throws_ok($$insert into public.public_tracks (name, start_line, anchor, direction, track)
  values ('Pirate', null, null, 0, '{}')$$, '42501', null, 'catalogue : aucune insertion directe');
select throws_ok($$update public.public_tracks set name = 'Pirate'$$, '42501', null, 'catalogue : aucune modification directe');
select throws_ok($$delete from public.public_tracks$$, '42501', null, 'catalogue : aucune suppression directe');
select tests.as_anon();
select throws_ok('select id from public.public_tracks', '42501', null, 'catalogue : illisible sans compte');

-- masquage et version de géométrie (administration, en postgres)
reset role;
update public.public_tracks set status = 'hidden' where name = 'Piste 1';
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is((select count(*)::int from public.public_tracks), 3, 'catalogue : un circuit masqué disparaît');
reset role;
update public.public_tracks set name = 'Spa renommé' where name = 'Spa';
select is((select geometry_version from public.public_tracks where name = 'Spa renommé'), 1,
          'géométrie inchangée : version stable');
update public.public_tracks set start_line = extensions.st_makeline(
  extensions.st_makepoint(5.9, 50.4)::extensions.geography::extensions.geometry,
  extensions.st_makepoint(5.9001, 50.4)::extensions.geography::extensions.geometry)::extensions.geography
  where name = 'Spa renommé';
select is((select geometry_version from public.public_tracks where name = 'Spa renommé'), 2,
          'ligne d''arrivée déplacée : version de géométrie +1');

-- ================================================================== nearest_tracks
-- Spa (50.4372, 5.9714) est maintenant déplacé : on interroge près de « Loin » (48, 2) et de A
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is((select array_agg(kind || ':' || name order by distance_m) from public.nearest_tracks(41.0, 5.0, 3000)),
          array['own:Piste 1'], 'nearest_tracks : mes circuits à portée (le circuit masqué ne vient pas du catalogue)');
select is((select array_agg(kind || ':' || name order by distance_m) from public.nearest_tracks(41.0, 5.0, 3000)
           where kind = 'public'), null, 'nearest_tracks : le circuit public masqué est exclu');
select is((select array_agg(kind || ':' || name order by distance_m) from public.nearest_tracks(42.0005, 5.0, 3000)),
          array['own:Piste 2', 'public:Piste 2'], 'nearest_tracks : circuit personnel et public à portée, le plus proche d''abord');
select public.sync_upsert('track', 'a-t2', tests.mk_track('Piste 2', 42, 5) || jsonb_build_object('publicTrackId',
  (select id from public.public_tracks where name = 'Piste 2')), 20);
select is((select array_agg(kind) from public.nearest_tracks(42.0, 5.0, 3000)), array['own'],
          'nearest_tracks : un circuit public déjà copié n''est renvoyé qu''une fois');
select is((select count(*)::int from public.nearest_tracks(42.0, 5.0, 100)), 1, 'nearest_tracks : rayon de 100 m');
select is((select count(*)::int from public.nearest_tracks(42.1, 5.0, 3000)), 0, 'nearest_tracks : rien hors du rayon');
select throws_ok('select * from public.nearest_tracks(100, 5, 3000)', 'P0001', 'invalid', 'nearest_tracks : latitude invalide');
select throws_ok('select * from public.nearest_tracks(45, 5, 0)', 'P0001', 'invalid', 'nearest_tracks : rayon invalide');
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is((select count(*)::int from public.nearest_tracks(41.0, 5.0, 3000)), 0,
          'nearest_tracks : les circuits personnels d''un autre ne sont pas visibles');
select tests.as_anon();
select throws_ok('select * from public.nearest_tracks(45, 5, 3000)', '42501', null, 'nearest_tracks : refusé sans compte');

select * from finish();
rollback;
