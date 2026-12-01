-- Tours vérifiés et classements : visibilité (public / privé / amis / bloqué), périodes, type de kart,
-- pagination, karts de location (k-anonymat), invalidation, reconstruction.
begin;

select plan(51);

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

-- un pilote : compte, pseudo, visibilité, type de kart du profil
create function tests.pilot(c text, uname text, is_pub boolean, ktype text) returns void language plpgsql as $$
begin
  insert into auth.users (id, email) values (('00000000-0000-4000-8000-00000000000' || c)::uuid, c || '@test.local');
  update public.profiles set username = uname, is_public = is_pub, kart_type = ktype
    where id = ('00000000-0000-4000-8000-00000000000' || c)::uuid;
end $$;

-- une session avec trace rattachée, puis ses vérifications : une ligne « verified » (lap 1) à `ms`
create function tests.lap(c text, sid text, started_ms bigint, ms int, kart text default null, rejected_ms int default null)
returns void language plpgsql as $$
declare
  u uuid := ('00000000-0000-4000-8000-00000000000' || c)::uuid;
  rows_json jsonb;
begin
  insert into public.sessions (user_id, id, started_at, summary, updated_at)
    values (u, sid, started_ms,
            jsonb_build_object('setup', case when kart is null then '{}'::jsonb
                                             else jsonb_build_object('kartId', kart) end), 1);
  update public.sessions set trace_path = u::text || '/' || sid || '.ckt', trace_format = 'ckt1',
         trace_bytes = 100, trace_sha256 = repeat('a', 64), trace_fix_count = 10, trace_uploaded_at = now()
    where user_id = u and id = sid;
  rows_json := jsonb_build_array(jsonb_build_object(
    'lap_n', 1, 'public_track_id', 'cccccccc-0000-4000-8000-000000000001', 'geometry_version', 1,
    'status', 'verified', 'time_ms', ms, 'client_time_ms', ms, 'trace_sha256', repeat('a', 64), 'algo_version', 't'));
  if rejected_ms is not null then
    rows_json := rows_json || jsonb_build_array(jsonb_build_object(
      'lap_n', 2, 'public_track_id', 'cccccccc-0000-4000-8000-000000000001', 'geometry_version', 1,
      'status', 'rejected', 'reason', 'speed', 'time_ms', rejected_ms, 'trace_sha256', repeat('a', 64), 'algo_version', 't'));
  end if;
  perform private.record_verifications(u, sid, rows_json);
end $$;

-- le classement sous forme de texte « pseudo:rang:temps[:moi][:ami] », dans l'ordre renvoyé
create function tests.board(p_scope text default 'all', p_period text default 'all', p_kart text default null,
                            p_limit int default 50, p_offset int default 0) returns text language sql as $$
  select string_agg(g.username || ':' || g.rank || ':' || g.time_ms
                    || case when g.is_me then ':moi' else '' end || case when g.is_friend then ':ami' else '' end,
                    ',' order by g.ord)
  from public.get_leaderboard('cccccccc-0000-4000-8000-000000000001', p_scope, p_period, p_kart, p_limit, p_offset)
       with ordinality as g(rank, username, time_ms, kart_type, driven_at, is_me, is_friend, ord)
$$;

-- ------------------------------------------------------------------ données
delete from public.public_tracks;
insert into public.public_tracks (id, name, start_line, anchor, direction, length_m, track)
  values ('cccccccc-0000-4000-8000-000000000001', 'Circuit test',
          private.line_from_gate('{"a":{"lat":50,"lon":5},"b":{"lat":50,"lon":5.0002}}'),
          extensions.st_setsrid(extensions.st_makepoint(5.0001, 50), 4326)::extensions.geography, 1, 1000, '{}');

select tests.pilot('a', 'Ann', true, 'twoStroke');
select tests.pilot('b', 'Ben', true, 'twoStroke');
select tests.pilot('c', 'Cid', false, 'twoStroke');
select tests.pilot('d', 'Dee', true, 'electric');
select tests.pilot('e', 'Eve', true, 'rental');
select tests.pilot('f', 'Fay', true, 'rental');

-- karts de location n° 7 (centre = le circuit test) et n° 9
insert into public.karts (user_id, id, data, updated_at)
  select u, 'kart-' || n,
         jsonb_build_object('name', 'Loc ' || n, 'kind', 'rental', 'rentalNumber', n,
                            'centerTrackId', 'cccccccc-0000-4000-8000-000000000001'), 1
  from (values ('00000000-0000-4000-8000-00000000000b'::uuid, '7'), ('00000000-0000-4000-8000-00000000000e'::uuid, '7'),
               ('00000000-0000-4000-8000-00000000000f'::uuid, '7'), ('00000000-0000-4000-8000-00000000000e'::uuid, '9'),
               ('00000000-0000-4000-8000-00000000000f'::uuid, '9')) v(u, n);

select tests.lap('a', 'sa', (extract(epoch from now()) * 1000)::bigint, 50000, null, 40000);
select tests.lap('b', 'sb', (extract(epoch from now()) * 1000)::bigint, 51000);
select tests.lap('b', 'sb2', (extract(epoch from now()) * 1000)::bigint, 50500, 'kart-7');
select tests.lap('c', 'sc', (extract(epoch from now()) * 1000)::bigint, 49500);
select tests.lap('d', 'sd', (extract(epoch from now()) * 1000)::bigint, 52000);
select tests.lap('d', 'sd-old', ((extract(epoch from now()) - 70 * 86400) * 1000)::bigint, 48000);
select tests.lap('e', 'se7', (extract(epoch from now()) * 1000)::bigint, 51000, 'kart-7');
select tests.lap('f', 'sf7', (extract(epoch from now()) * 1000)::bigint, 53000, 'kart-7');
select tests.lap('e', 'se9', (extract(epoch from now()) * 1000)::bigint, 55000, 'kart-9');
select tests.lap('f', 'sf9', (extract(epoch from now()) * 1000)::bigint, 56000, 'kart-9');

select is((select count(*)::int from public.lap_verifications where status = 'verified'), 10, 'vérifications enregistrées');
select is((select kart_type from public.lap_verifications where session_id = 'sb2'), 'rental',
          'type de kart : celui du kart de la session');
select is((select kart_type from public.lap_verifications where session_id = 'sb'), 'twoStroke',
          'type de kart : à défaut, celui du profil');
select is((select rental_number from public.lap_verifications where session_id = 'sb2'), '7',
          'numéro de location : copié du kart du centre');
select is((select count(*)::int from private.leaderboard_best), 8, 'meilleurs temps tenus par trigger (un par pilote, type, mois)');

-- ------------------------------------------------------------------ classement général
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is(tests.board(), 'Dee:1:48000,Ann:2:50000:moi,Ben:3:50500,Eve:4:51000,Fay:5:53000',
          'tous : profils publics seulement (Cid, privé, est absent), tours rejetés ignorés');
select is((select bool_and((g.driven_at at time zone 'Europe/Paris')::time = time '00:00')
           from public.get_leaderboard('cccccccc-0000-4000-8000-000000000001') g), true,
          'S6 : la date de passage est arrondie au jour (pas d''heure précise)');
select is(tests.board('all', 'month'), 'Ann:1:50000:moi,Ben:2:50500,Eve:3:51000,Dee:4:52000,Fay:5:53000',
          'mois courant : le tour d''il y a 70 jours sort');
select is(tests.board('all', 'all', 'twoStroke'), 'Ann:1:50000:moi,Ben:2:51000', 'filtre par type de kart');
select is(tests.board('all', 'all', 'rental'), 'Ben:1:50500,Eve:2:51000,Fay:3:53000', 'filtre : karts de location');
select is(tests.board('all', 'all', 'electric'), 'Dee:1:48000', 'filtre : électrique');
select is(tests.board('all', 'all', null, 2, 0), 'Dee:1:48000,Ann:2:50000:moi', 'pagination : première page');
select is(tests.board('all', 'all', null, 2, 2), 'Ben:3:50500,Eve:4:51000,Ann:2:50000:moi',
          'pagination : ma ligne est ajoutée en fin de page si elle n''y est pas');
select is(tests.board('friends'), 'Ann:1:50000:moi', 'amis : seul moi tant que je n''ai pas d''amis');

-- le profil privé se voit lui-même, jamais des autres
select tests.as_user('00000000-0000-4000-8000-00000000000c');
select is(tests.board(), 'Dee:1:48000,Cid:2:49500:moi,Ann:3:50000,Ben:4:50500,Eve:5:51000,Fay:6:53000',
          'profil privé : il se voit, au bon rang');
select tests.as_user('00000000-0000-4000-8000-00000000000e');
select is(tests.board() like '%Cid%', false, 'profil privé : invisible des autres');

-- amis : un profil privé apparaît pour ses amis acceptés (consentement mutuel)
reset role;
insert into public.friendships (user_low, user_high, requested_by, status)
  values ('00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000c',
          '00000000-0000-4000-8000-00000000000a', 'accepted'),
         ('00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000d',
          '00000000-0000-4000-8000-00000000000d', 'pending');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is(tests.board('friends'), 'Cid:1:49500:ami,Ann:2:50000:moi', 'amis : le profil privé d''un ami accepté apparaît ; pas les demandes en attente');
select is(tests.board('all') like '%Cid%', false, 'tous : un profil privé reste absent même pour ses amis (portée « amis » pour cela)');
select tests.as_user('00000000-0000-4000-8000-00000000000d');
select is(tests.board('friends'), 'Dee:1:48000:moi', 'amis : une demande en attente ne compte pas');

-- blocage dans un sens ou l'autre
reset role;
insert into public.friendships (user_low, user_high, requested_by, status, blocked_by)
  values ('00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b',
          '00000000-0000-4000-8000-00000000000a', 'blocked', '00000000-0000-4000-8000-00000000000a');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is(tests.board() like '%Ben%', false, 'blocage : Ben disparaît pour celui qui l''a bloqué');
select tests.as_user('00000000-0000-4000-8000-00000000000b');
select is(tests.board() like '%Ann%', false, 'blocage : et Ann disparaît pour le bloqué');
reset role;
delete from public.friendships where status = 'blocked';

-- paramètres
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select throws_ok($$select * from public.get_leaderboard('cccccccc-0000-4000-8000-000000000001', 'monde')$$,
  'P0001', 'invalid', 'portée inconnue refusée');
select throws_ok($$select * from public.get_leaderboard('cccccccc-0000-4000-8000-000000000001', 'all', 'hier')$$,
  'P0001', 'invalid', 'période inconnue refusée');
select is(tests.board('all', 'all', null, 1000, 0) like 'Dee:1:48000%', true, 'limite plafonnée sans erreur');
reset role;
update public.public_tracks set status = 'hidden';
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is(tests.board(), null, 'circuit masqué : pas de classement');
reset role;
update public.public_tracks set status = 'public';

-- ------------------------------------------------------------------ karts de location (agrégat anonyme)
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is((select row(rental_number, drivers, laps, best_time_ms, median_best_ms)::text
           from public.get_rental_kart_ranking('cccccccc-0000-4000-8000-000000000001')),
          '(7,3,3,50500,51000)', 'karts de location : 3 pilotes ⇒ le n° 7 apparaît (le n° 9, 2 pilotes, non)');
select is((select count(*)::int from public.get_rental_kart_ranking('cccccccc-0000-4000-8000-000000000001', 'month')), 1,
          'karts de location : période du mois');
select throws_ok($$select * from public.get_rental_kart_ranking('cccccccc-0000-4000-8000-000000000001', 'x')$$,
  'P0001', 'invalid', 'karts de location : période inconnue refusée');
reset role;
-- un 3e pilote sur le n° 9 le fait apparaître ; en retirer un fait disparaître le n° 7
select tests.lap('d', 'sd9', (extract(epoch from now()) * 1000)::bigint, 57000, null);
update public.sessions set summary = jsonb_build_object('setup', jsonb_build_object('kartId', 'kart-9'))
  where user_id = '00000000-0000-4000-8000-00000000000d' and id = 'sd9';
insert into public.karts (user_id, id, data, updated_at)
  values ('00000000-0000-4000-8000-00000000000d', 'kart-9', jsonb_build_object('name', 'Loc 9', 'kind', 'rental',
          'rentalNumber', '9', 'centerTrackId', 'cccccccc-0000-4000-8000-000000000001'), 1);
select tests.lap('d', 'sd9b', (extract(epoch from now()) * 1000)::bigint, 57500, 'kart-9');
select tests.as_user('00000000-0000-4000-8000-00000000000a');
select is((select array_agg(rental_number order by rental_number) from public.get_rental_kart_ranking('cccccccc-0000-4000-8000-000000000001')),
          array['7', '9'], 'karts de location : un 3e pilote fait apparaître le n° 9');

-- ------------------------------------------------------------------ invalidation et reconstruction
reset role;
select is((select count(*)::int from private.leaderboard_best where user_id = '00000000-0000-4000-8000-00000000000a'), 1,
          'avant : Ann a une ligne de classement');
update public.sessions set trace_sha256 = repeat('b', 64)
  where user_id = '00000000-0000-4000-8000-00000000000a' and id = 'sa';
select is((select count(*)::int from public.lap_verifications where session_id = 'sa'), 0,
          'nouvelle trace : les vérifications de la session sont supprimées');
select is((select count(*)::int from private.leaderboard_best where user_id = '00000000-0000-4000-8000-00000000000a'), 0,
          'nouvelle trace : Ann sort du classement');
update public.sessions set deleted_at = 5 where user_id = '00000000-0000-4000-8000-00000000000b' and id = 'sb2';
select is((select count(*)::int from public.lap_verifications where session_id = 'sb2'), 0,
          'session supprimée : ses vérifications aussi');
select is((select best_time_ms from private.leaderboard_best where user_id = '00000000-0000-4000-8000-00000000000b'),
          51000, 'session supprimée : le classement repasse au meilleur temps restant');

-- remplacement des vérifications d'une session
select throws_ok($$select private.record_verifications('00000000-0000-4000-8000-00000000000b', 'sb',
  '[{"lap_n":1,"public_track_id":"cccccccc-0000-4000-8000-000000000001","geometry_version":1,"status":"verified","time_ms":1,"trace_sha256":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","algo_version":"t"}]')$$,
  'P0001', 'trace_changed', 'vérification d''une autre trace que celle rattachée : refusée');
select throws_ok($$select private.record_verifications('00000000-0000-4000-8000-00000000000b', 'inconnue', '[]')$$,
  'P0001', 'not_found', 'vérification d''une session inconnue : refusée');
select throws_ok($$select private.record_verifications('00000000-0000-4000-8000-00000000000b', 'sb', '{}')$$,
  'P0001', 'invalid', 'lot de vérifications non tableau : refusé');
select throws_ok($$select private.record_verifications('00000000-0000-4000-8000-00000000000b', 'sb',
  '[{"lap_n":1,"public_track_id":"cccccccc-0000-4000-8000-000000000001","geometry_version":1,"status":"verified","trace_sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","algo_version":"t"}]')$$,
  'P0001', 'invalid', 'tour « verified » sans temps : refusé');
select is(private.record_verifications('00000000-0000-4000-8000-00000000000b', 'sb',
  '[{"lap_n":1,"public_track_id":"cccccccc-0000-4000-8000-000000000001","geometry_version":1,"status":"verified","time_ms":49900,"trace_sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","algo_version":"t2"}]'),
  1, 'record_verifications : remplace les lignes de la session');
select is((select best_time_ms from private.leaderboard_best where user_id = '00000000-0000-4000-8000-00000000000b'),
          49900, 'le classement suit le remplacement');

-- reconstruction complète = état tenu par triggers
create temp table before_rebuild as
  select public_track_id, user_id, kart_type, month, best_time_ms from private.leaderboard_best;
select is(private.rebuild_leaderboard()::int, (select count(*)::int from before_rebuild), 'rebuild : même nombre de lignes');
select is((select count(*)::int from (
             select public_track_id, user_id, kart_type, month, best_time_ms from private.leaderboard_best
             except select * from before_rebuild) x), 0, 'rebuild : mêmes valeurs');

-- géométrie modifiée : les vérifications d'une autre version sortent du classement
update public.public_tracks set start_line = private.line_from_gate('{"a":{"lat":50.1,"lon":5},"b":{"lat":50.1,"lon":5.0002}}');
select is((select geometry_version from public.public_tracks), 2, 'géométrie déplacée : version 2');
select is((select count(*)::int from private.leaderboard_best), 0, 'géométrie déplacée : classement vidé (anciennes vérifications)');

-- ------------------------------------------------------------------ droits
select tests.as_user('00000000-0000-4000-8000-00000000000e');
select is((select count(*)::int from public.lap_verifications), 2, 'chacun lit ses propres vérifications');
select throws_ok('select * from private.leaderboard_best', '42501', null, 'classement interne illisible');
select throws_ok($$insert into public.lap_verifications (user_id, session_id, lap_n, public_track_id, geometry_version, status, time_ms, driven_at, trace_sha256, algo_version)
  values ('00000000-0000-4000-8000-00000000000e', 'se7', 9, 'cccccccc-0000-4000-8000-000000000001', 1, 'verified', 1000, now(), repeat('a', 64), 't')$$,
  '42501', null, 'vérification : insertion directe refusée');
select throws_ok($$select public.record_verifications('00000000-0000-4000-8000-00000000000e', 'se7', '[]')$$,
  '42501', null, 'record_verifications refusée aux utilisateurs');
select tests.as_anon();
select throws_ok($$select public.record_verifications('00000000-0000-4000-8000-00000000000e', 'se7', '[]')$$,
  '42501', null, 'record_verifications refusée à anon');
select throws_ok($$select * from public.get_leaderboard('cccccccc-0000-4000-8000-000000000001')$$,
  '42501', null, 'classement refusé à anon');
reset role;
select set_config('role', 'service_role', true);
select is(public.record_verifications('00000000-0000-4000-8000-00000000000e', 'se7', '[]'), 0,
          'record_verifications ouverte à service_role');
reset role;

select * from finish();
rollback;
