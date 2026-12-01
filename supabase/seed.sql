-- Données de démonstration — LOCAL SEULEMENT (`supabase start` / `supabase db reset`, harnais PGlite).
-- Le seed n'est JAMAIS appliqué à un projet hébergé (`supabase db push` n'exécute que les migrations).
--
-- Utilisateur de test (local uniquement) :
--     e-mail       test@chrono.local
--     mot de passe chrono-test-2026
-- Il possède : un profil public (pseudo « testeur »), 2 karts (dont un de location), 2 circuits
-- personnels, 3 sessions simulées avec leurs tours.
-- Circuits publics : coordonnées APPROXIMATIVES (à ±100 m) de vrais circuits, pour essayer
-- `nearest_tracks` ; ne pas s'en servir pour chronométrer.
--
-- Les tests pgTAP ne dépendent pas de ce fichier (ils créent leurs propres utilisateurs).

-- ------------------------------------------------------------------ utilisateur de test
do $seed$
declare
  uid uuid := '00000000-0000-4000-8000-0000000000e1';
  pwd text;
begin
  -- mot de passe haché avec bcrypt quand pgcrypto est là (pile Supabase) ; sinon (harnais PGlite)
  -- un haché factice : la connexion n'y est pas testée
  if exists (select 1 from pg_extension where extname = 'pgcrypto') then
    execute $q$select extensions.crypt('chrono-test-2026', extensions.gen_salt('bf'))$q$ into pwd;
  else
    pwd := '$2a$10$0000000000000000000000.0000000000000000000000000000000';
  end if;

  insert into auth.users
      (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
       raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token,
       email_change, email_change_token_new, created_at, updated_at)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated',
            'test@chrono.local', pwd, now(),
            '{"provider":"email","providers":["email"]}', '{}', '', '', '', '', now(), now())
    on conflict (id) do nothing;

  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at)
    values (uid::text, uid,
            jsonb_build_object('sub', uid::text, 'email', 'test@chrono.local', 'email_verified', false),
            'email', now())
    on conflict (provider_id, provider) do nothing;
end
$seed$;

-- profil créé par le déclencheur d'inscription : on le remplit (version client 1 000 : la synchro
-- d'un vrai appareil, plus récente, prendra le dessus)
update public.profiles
  set first_name = 'Testeur', level = 'regular', kart_type = 'rental', category = 'Senior',
      units = 'kmh', language = 'fr', updated_at = 1000,
      username = 'testeur', is_public = true
  where id = '00000000-0000-4000-8000-0000000000e1';

-- ------------------------------------------------------------------ circuits publics (catalogue)
-- 5 circuits d'exemple : ligne d'arrivée de ~14 m, tracé ovale de ~600 m autour, une porte de secteur.
insert into public.public_tracks
    (id, name, country, city, start_line, split_lines, outline, anchor, direction, length_m, track, status)
  select s.id, s.name, s.country, s.city,
         private.line_from_gate(g.start_gate), private.multiline_from_gates(g.splits),
         private.line_from_points(g.outline),
         extensions.st_lineinterpolatepoint(private.line_from_gate(g.start_gate)::extensions.geometry, 0.5)
           ::extensions.geography,
         1, s.length_m,
         jsonb_build_object('id', s.id::text, 'name', s.name, 'country', s.country, 'city', s.city,
                            'start', g.start_gate, 'direction', 1, 'splits', g.splits,
                            'outline', g.outline, 'lengthM', s.length_m, 'source', 'imported',
                            'publicTrackId', s.id::text, 'createdAt', 1700000000000, 'updatedAt', 1700000000000),
         s.status
  from (values
    ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'Circuit du Castellet - karting (exemple)', 'FR', 'Le Castellet', 43.2506, 5.7917, 1150, 'verified'),
    ('aaaaaaaa-0000-4000-8000-000000000002'::uuid, 'Le Mans - karting Bugatti (exemple)', 'FR', 'Le Mans', 47.9561, 0.2079, 1060, 'verified'),
    ('aaaaaaaa-0000-4000-8000-000000000003'::uuid, 'Genk - karting (exemple)', 'BE', 'Genk', 50.9972, 5.5783, 1370, 'public'),
    ('aaaaaaaa-0000-4000-8000-000000000004'::uuid, 'Mariembourg - karting (exemple)', 'BE', 'Mariembourg', 50.0953, 4.5131, 900, 'public'),
    ('aaaaaaaa-0000-4000-8000-000000000005'::uuid, 'Lonato - karting (exemple)', 'IT', 'Lonato del Garda', 45.4604, 10.4297, 1300, 'public')
  ) as s(id, name, country, city, lat, lon, length_m, status)
  cross join lateral (
    select
      jsonb_build_object(
        'a', jsonb_build_object('lat', s.lat, 'lon', s.lon - 0.00009),
        'b', jsonb_build_object('lat', s.lat, 'lon', s.lon + 0.00009)) as start_gate,
      jsonb_build_array(jsonb_build_object(
        'a', jsonb_build_object('lat', s.lat + 0.0020, 'lon', s.lon + 0.0030),
        'b', jsonb_build_object('lat', s.lat + 0.0022, 'lon', s.lon + 0.0030))) as splits,
      jsonb_build_array(
        jsonb_build_object('lat', s.lat, 'lon', s.lon),
        jsonb_build_object('lat', s.lat + 0.0010, 'lon', s.lon + 0.0030),
        jsonb_build_object('lat', s.lat + 0.0030, 'lon', s.lon + 0.0045),
        jsonb_build_object('lat', s.lat + 0.0045, 'lon', s.lon + 0.0020),
        jsonb_build_object('lat', s.lat + 0.0030, 'lon', s.lon - 0.0010),
        jsonb_build_object('lat', s.lat + 0.0010, 'lon', s.lon - 0.0015),
        jsonb_build_object('lat', s.lat, 'lon', s.lon)) as outline
  ) g
  on conflict (id) do nothing;

-- ------------------------------------------------------------------ données de l'utilisateur de test
insert into public.karts (user_id, id, data, updated_at)
  values
    ('00000000-0000-4000-8000-0000000000e1', md5('seed-kart-own')::uuid::text,
     jsonb_build_object('id', md5('seed-kart-own')::uuid::text, 'name', 'Mon kart', 'chassis', 'Chassis 2024',
                        'engine', 'IAME X30', 'kind', 'owned', 'kartType', 'twoStroke', 'createdAt', 1700000000000),
     1700000000000),
    ('00000000-0000-4000-8000-0000000000e1', md5('seed-kart-rental')::uuid::text,
     jsonb_build_object('id', md5('seed-kart-rental')::uuid::text, 'name', 'Kart de location n°12',
                        'kind', 'rental', 'kartType', 'rental', 'rentalNumber', '12',
                        'centerTrackId', 'aaaaaaaa-0000-4000-8000-000000000003', 'createdAt', 1700000000000),
     1700000000000)
  on conflict do nothing;

-- un circuit personnel copié du catalogue (même id) et un circuit créé à la main
insert into public.tracks (user_id, id, data, updated_at)
  select '00000000-0000-4000-8000-0000000000e1', p.id::text,
         p.track || jsonb_build_object('source', 'imported'), 1700000000000
  from public.public_tracks p where p.id = 'aaaaaaaa-0000-4000-8000-000000000003'
  on conflict do nothing;
insert into public.tracks (user_id, id, data, updated_at)
  values ('00000000-0000-4000-8000-0000000000e1', md5('seed-track-mine')::uuid::text,
          jsonb_build_object(
            'id', md5('seed-track-mine')::uuid::text, 'name', 'Piste du club', 'source', 'user', 'direction', 1,
            'lengthM', 820,
            'start', jsonb_build_object('a', jsonb_build_object('lat', 48.8600, 'lon', 2.3500),
                                         'b', jsonb_build_object('lat', 48.8600, 'lon', 2.3502)),
            'splits', jsonb_build_array(),
            'createdAt', 1700000000000, 'updatedAt', 1700000000000),
          1700000000000)
  on conflict do nothing;

-- 3 sessions simulées (8 tours chacune, 52 à 56 s, dont un tour invalide)
insert into public.sessions (user_id, id, track_id, started_at, summary, updated_at)
  select '00000000-0000-4000-8000-0000000000e1', md5('seed-session-' || n)::uuid::text,
         'aaaaaaaa-0000-4000-8000-000000000003',
         1700000000000 + n * 86400000,
         jsonb_build_object(
           'id', md5('seed-session-' || n)::uuid::text, 'trackId', 'aaaaaaaa-0000-4000-8000-000000000003',
           'startedAt', 1700000000000 + n * 86400000, 'endedAt', 1700000000000 + n * 86400000 + 900000,
           'source', 'phone', 'lapCount', 8, 'bestLapMs', 52300 - n * 100, 'theoreticalBestMs', 52000 - n * 100,
           'consistency', 82 + n, 'name', 'Séance d''essai ' || n,
           'setup', jsonb_build_object('kartId', md5('seed-kart-rental')::uuid::text, 'weather', 'dry',
                                       'airTempC', 14 + n, 'trackTempC', 18 + n)),
         1700000000000 + n * 86400000 + 1
  from generate_series(1, 3) n
  on conflict do nothing;

insert into public.laps (user_id, session_id, n, data)
  select '00000000-0000-4000-8000-0000000000e1', md5('seed-session-' || s)::uuid::text, l,
         jsonb_build_object(
           'n', l, 'startT', (l - 1) * 54000, 'endT', l * 54000 - 1000 + (l * 137 % 3000) - (s * 100),
           'timeMs', 53000 + (l * 137 % 3000) - (s * 100), 'distanceM', 1370,
           'sectorMs', jsonb_build_array(26000 + (l * 61 % 800), 27000 + (l * 76 % 2200) - (s * 100)),
           'maxSpeed', 24.5 + (l % 3) * 0.3, 'minSpeed', 9.1, 'valid', l <> 5,
           'fixRange', jsonb_build_array((l - 1) * 1350, l * 1350 - 1))
  from generate_series(1, 3) s, generate_series(1, 8) l
  on conflict do nothing;
