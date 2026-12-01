-- Chrono Karting — backend v2, migration 2/4 : tables synchronisées (docs/backend/DATA_MODEL.md §2.1-2.8).
--
-- Principe : le JSON v1 (`data`, `summary`, laps.`data`) reste la forme canonique que l'app envoie et
-- relit. Les colonnes typées ajoutées en sont des PROJECTIONS recalculées par trigger à chaque
-- écriture (quel que soit le chemin : sync_upsert v1, sync_push v2, PostgREST direct) ; une valeur
-- écrite par le client y est écrasée. Toute lecture est « sûre » : illisible → NULL, jamais d'erreur.
--
-- Ordre des triggers d'une même table (alphabétique) : NN_tombstone → NN_derive → NN_quota → *_touch.

-- ================================================================== profiles
alter table public.profiles
  add column language text not null default 'system' check (language in ('system', 'fr', 'en')),
  add column username text check (username ~ '^[A-Za-z0-9_.-]{3,20}$'),
  add column is_public boolean not null default false,
  add column avatar_path text,
  add column created_at timestamptz not null default now(),
  add constraint profiles_public_needs_username check (not is_public or username is not null),
  add constraint profiles_avatar_path_format
    check (avatar_path is null or avatar_path ~ ('^' || id::text || '/[0-9a-f-]{36}\.(webp|jpg|png)$'));

create unique index profiles_username_key on public.profiles (lower(username));
create index profiles_public on public.profiles (is_public) where is_public;

-- personne ne supprime son profil seul : la suppression passe par le compte
drop policy "own profile: delete" on public.profiles;

-- pseudo, visibilité et avatar ne changent que par les RPC (security definer) ; `sync_upsert` n'écrit
-- que les colonnes ci-dessous
revoke insert, update on public.profiles from authenticated;
grant insert (id, first_name, level, kart_type, category, units, updated_at, language)
  on public.profiles to authenticated;
grant update (first_name, level, kart_type, category, units, updated_at, language)
  on public.profiles to authenticated;

-- ================================================================== quota (toutes tables synchronisées)
-- Plafond de lignes vivantes par utilisateur, vérifié à l'INSERT d'une nouvelle clé (un upsert qui
-- met à jour une ligne existante passe toujours). Argument : la limite.
create function private.enforce_quota()
returns trigger language plpgsql set search_path = '' as $$
declare
  already boolean;
  n bigint;
begin
  if new.deleted_at is not null then
    return new;
  end if;
  execute format('select exists (select 1 from %I.%I where user_id = $1 and id = $2)',
                 tg_table_schema, tg_table_name)
    into already using new.user_id, new.id;
  if already then
    return new;
  end if;
  execute format('select count(*) from %I.%I where user_id = $1 and deleted_at is null',
                 tg_table_schema, tg_table_name)
    into n using new.user_id;
  if n >= tg_argv[0]::int then
    raise exception 'quota_exceeded' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ================================================================== tracks (circuits personnels)
alter table public.tracks
  add column created_at timestamptz not null default now(),
  add column name text,
  add column country char(2),
  add column city text,
  add column source text,
  add column direction smallint,
  add column length_m real,
  add column start_line extensions.geography(LineString, 4326),
  add column split_lines extensions.geography(MultiLineString, 4326),
  add column outline extensions.geography(LineString, 4326),
  add column anchor extensions.geography(Point, 4326),
  add column public_track_id uuid;

alter table public.tracks
  add constraint tracks_data_size check (pg_column_size(data) <= 262144) not valid;

create function private.tracks_tombstone()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is not null then
    new.data := '{}'::jsonb;
  end if;
  return new;
end $$;

create function private.tracks_derive()
returns trigger language plpgsql set search_path = '' as $$
declare
  d jsonb := case when jsonb_typeof(new.data) = 'object' then new.data else '{}'::jsonb end;
begin
  new.name := left(nullif(btrim(d ->> 'name'), ''), 80);
  new.country := case when d ->> 'country' ~ '^[A-Za-z]{2}$' then upper(d ->> 'country') end;
  new.city := left(nullif(btrim(d ->> 'city'), ''), 80);
  new.source := case when d ->> 'source' in ('builtin', 'user', 'imported') then d ->> 'source' end;
  new.direction := private.try_int_between(d ->> 'direction', -1, 1);
  new.length_m := private.try_real_between(d ->> 'lengthM', 50, 20000);
  new.start_line := private.line_from_gate(d -> 'start');
  new.split_lines := private.multiline_from_gates(d -> 'splits');
  new.outline := private.line_from_points(d -> 'outline');
  -- repère du circuit : milieu de la ligne d'arrivée, à défaut le premier point du tracé
  new.anchor := coalesce(
    extensions.st_lineinterpolatepoint(new.start_line::extensions.geometry, 0.5)::extensions.geography,
    extensions.st_pointn(new.outline::extensions.geometry, 1)::extensions.geography);
  new.public_track_id := private.try_uuid(d ->> 'publicTrackId');
  return new;
end $$;

create trigger tracks_10_tombstone before insert or update on public.tracks
  for each row execute function private.tracks_tombstone();
create trigger tracks_20_derive before insert or update on public.tracks
  for each row execute function private.tracks_derive();
create trigger tracks_30_quota before insert on public.tracks
  for each row execute function private.enforce_quota(200);

drop index public.tracks_cursor;
create index tracks_cursor on public.tracks (user_id, server_updated_at, id);
create index tracks_anchor on public.tracks using gist (anchor);
create index tracks_outline on public.tracks using gist (outline);
create index tracks_public_track on public.tracks (public_track_id) where public_track_id is not null;
create index tracks_tombstones on public.tracks (deleted_at) where deleted_at is not null;

drop policy "own rows: delete" on public.tracks;

-- ================================================================== karts (possédés et de location)
alter table public.karts
  add column created_at timestamptz not null default now(),
  add column name text,
  add column kind text not null default 'owned' check (kind in ('owned', 'rental')),
  add column kart_type text check (kart_type in ('rental', 'twoStroke', 'fourStroke', 'electric')),
  add column rental_number text,
  add column center_track_id uuid;

alter table public.karts
  add constraint karts_data_size check (pg_column_size(data) <= 8192) not valid;

create function private.karts_tombstone()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is not null then
    new.data := '{}'::jsonb;
  end if;
  return new;
end $$;

create function private.karts_derive()
returns trigger language plpgsql set search_path = '' as $$
declare
  d jsonb := case when jsonb_typeof(new.data) = 'object' then new.data else '{}'::jsonb end;
begin
  new.name := left(nullif(btrim(d ->> 'name'), ''), 60);
  new.kind := case when d ->> 'kind' in ('owned', 'rental') then d ->> 'kind' else 'owned' end;
  new.kart_type := case
    when new.kind = 'rental' then 'rental'
    when d ->> 'kartType' in ('rental', 'twoStroke', 'fourStroke', 'electric') then d ->> 'kartType'
  end;
  new.rental_number := case
    when new.kind = 'rental' then left(nullif(btrim(d ->> 'rentalNumber'), ''), 8)
  end;
  new.center_track_id := private.try_uuid(d ->> 'centerTrackId');
  return new;
end $$;

create trigger karts_10_tombstone before insert or update on public.karts
  for each row execute function private.karts_tombstone();
create trigger karts_20_derive before insert or update on public.karts
  for each row execute function private.karts_derive();
create trigger karts_30_quota before insert on public.karts
  for each row execute function private.enforce_quota(100);

drop index public.karts_cursor;
create index karts_cursor on public.karts (user_id, server_updated_at, id);
create index karts_center on public.karts (center_track_id, rental_number) where kind = 'rental';
create index karts_tombstones on public.karts (deleted_at) where deleted_at is not null;

drop policy "own rows: delete" on public.karts;

-- ================================================================== sessions
alter table public.sessions
  add column created_at timestamptz not null default now(),
  -- dérivées de `summary` (trigger)
  add column name text,
  add column started_on timestamptz,
  add column ended_at bigint,
  add column source text check (source in ('kartbox', 'phone', 'replay')),
  add column lap_count int,
  add column best_lap_ms int,
  add column theoretical_best_ms int,
  add column consistency real,
  add column setup jsonb,
  add column kart_id text,
  add column weather text check (weather in ('dry', 'damp', 'wet')),
  add column air_temp_c real,
  add column track_temp_c real,
  add column notes text,
  -- écrites par sync_push v2 (payload, hors summary)
  add column device_id text check (char_length(device_id) <= 64),
  add column gps_rate_hz real check (gps_rate_hz between 0 and 50),
  add column gps_quality text check (gps_quality in ('none', 'poor', 'fair', 'good')),
  add column gps_hacc_median_m real check (gps_hacc_median_m between 0 and 100),
  -- écrites par attach_trace seulement (security definer)
  add column trace_path text,
  add column trace_format text check (trace_format = 'ckt1'),
  add column trace_bytes int check (trace_bytes between 1 and 5242880),
  add column trace_sha256 text check (trace_sha256 ~ '^[0-9a-f]{64}$'),
  add column trace_fix_count int check (trace_fix_count >= 0),
  add column trace_imu_count int check (trace_imu_count >= 0),
  add column trace_uploaded_at timestamptz;

alter table public.sessions
  add constraint sessions_summary_size check (pg_column_size(summary) <= 16384) not valid;

-- une tombe n'a plus de contenu : ni résumé, ni circuit, ni trace (v1 ou v2)
create function private.sessions_tombstone()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is not null then
    new.summary := '{}'::jsonb;
    new.track_id := null;
    new.fixes_gz := null;
    new.imu_gz := null;
    new.trace_path := null;
    new.trace_format := null;
    new.trace_bytes := null;
    new.trace_sha256 := null;
    new.trace_fix_count := null;
    new.trace_imu_count := null;
    new.trace_uploaded_at := null;
  end if;
  return new;
end $$;

create function private.sessions_derive()
returns trigger language plpgsql set search_path = '' as $$
declare
  s jsonb := case when jsonb_typeof(new.summary) = 'object' then new.summary else '{}'::jsonb end;
  su jsonb := case when jsonb_typeof(s -> 'setup') = 'object' then s -> 'setup' end;
begin
  new.name := left(nullif(btrim(s ->> 'name'), ''), 80);
  new.started_on := case
    when new.started_at between 0 and 4102444800000 then to_timestamp(new.started_at / 1000.0)
  end;
  new.ended_at := case
    when private.try_num(s ->> 'endedAt') between 0 and 4102444800000
    then round(private.try_num(s ->> 'endedAt'))::bigint
  end;
  new.source := case when s ->> 'source' in ('kartbox', 'phone', 'replay') then s ->> 'source' end;
  new.lap_count := private.try_int_between(s ->> 'lapCount', 0, 1000);
  new.best_lap_ms := private.try_int_between(s ->> 'bestLapMs', 1, 3600000);
  new.theoretical_best_ms := private.try_int_between(s ->> 'theoreticalBestMs', 1, 3600000);
  new.consistency := private.try_real_between(s ->> 'consistency', 0, 100);
  new.setup := su;
  new.kart_id := left(nullif(btrim(su ->> 'kartId'), ''), 64);
  new.weather := case when su ->> 'weather' in ('dry', 'damp', 'wet') then su ->> 'weather' end;
  new.air_temp_c := private.try_real_between(su ->> 'airTempC', -30, 80);
  new.track_temp_c := private.try_real_between(su ->> 'trackTempC', -30, 80);
  new.notes := left(nullif(su ->> 'notes', ''), 2000);
  return new;
end $$;

-- Effets de bord d'une tombe, qui écrivent dans des tables sans droit pour `authenticated` :
-- security definer. Supprime tours et réglages de la session et met son fichier de trace en file
-- de suppression (jamais de `delete from storage.objects` en SQL).
-- La migration `v2_leaderboards` redéfinit cette fonction pour y ajouter `lap_verifications`.
create function private.sessions_after_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null and (tg_op = 'INSERT' or old.deleted_at is null) then
    delete from public.laps where user_id = new.user_id and session_id = new.id;
    delete from public.setups where user_id = new.user_id and session_id = new.id;
    if tg_op = 'UPDATE' and old.trace_path is not null then
      insert into private.storage_deletions (bucket, path, reason)
        values ('traces', old.trace_path, 'session_deleted')
        on conflict (bucket, path) do nothing;
    end if;
  end if;
  return null;
end $$;

create trigger sessions_10_tombstone before insert or update on public.sessions
  for each row execute function private.sessions_tombstone();
create trigger sessions_20_derive before insert or update on public.sessions
  for each row execute function private.sessions_derive();
create trigger sessions_30_quota before insert on public.sessions
  for each row execute function private.enforce_quota(5000);
create trigger sessions_90_after after insert or update on public.sessions
  for each row execute function private.sessions_after_change();

drop index public.sessions_cursor;
create index sessions_cursor on public.sessions (user_id, server_updated_at, id);
create index sessions_track on public.sessions (user_id, track_id);
create index sessions_started on public.sessions (user_id, started_at desc);
create index sessions_kart on public.sessions (user_id, kart_id);
create index sessions_tombstones on public.sessions (deleted_at) where deleted_at is not null;

drop policy "own rows: delete" on public.sessions;

-- `trace_*` n'est écrit que par attach_trace ; aucune colonne dérivée n'est ouverte non plus
-- (le trigger les recalcule de toute façon)
revoke insert, update on public.sessions from authenticated;
grant insert (user_id, id, track_id, started_at, summary, fixes_gz, imu_gz, updated_at, deleted_at,
              device_id, gps_rate_hz, gps_quality, gps_hacc_median_m)
  on public.sessions to authenticated;
grant update (track_id, started_at, summary, fixes_gz, imu_gz, updated_at, deleted_at,
              device_id, gps_rate_hz, gps_quality, gps_hacc_median_m)
  on public.sessions to authenticated;

-- ================================================================== laps (agrégat de la session)
alter table public.laps
  add column time_ms int,
  add column distance_m real,
  add column sector_ms int[],
  add column max_speed real,
  add column min_speed real,
  add column valid boolean not null default false,
  add column start_t double precision,
  add column end_t double precision,
  add column fix_start int,
  add column fix_end int;

alter table public.laps
  add constraint laps_n_range check (n between 1 and 1000) not valid,
  add constraint laps_data_size check (pg_column_size(data) <= 4096) not valid;

create function private.laps_derive()
returns trigger language plpgsql set search_path = '' as $$
declare
  d jsonb := case when jsonb_typeof(new.data) = 'object' then new.data else '{}'::jsonb end;
begin
  new.time_ms := private.try_int_between(d ->> 'timeMs', 1, 3600000);
  new.distance_m := private.try_real_between(d ->> 'distanceM', 0, 1000000);
  new.sector_ms := case
    when jsonb_typeof(d -> 'sectorMs') = 'array' and jsonb_array_length(d -> 'sectorMs') <= 50
    then array(select private.try_int_between(e.value, 0, 3600000)
               from jsonb_array_elements_text(d -> 'sectorMs') with ordinality as e(value, ord)
               order by e.ord)
  end;
  new.max_speed := private.try_real_between(d ->> 'maxSpeed', 0, 60);
  new.min_speed := private.try_real_between(d ->> 'minSpeed', 0, 60);
  new.valid := coalesce(d ->> 'valid' = 'true', false);
  new.start_t := private.try_num(d ->> 'startT')::double precision;
  new.end_t := private.try_num(d ->> 'endT')::double precision;
  new.fix_start := private.try_int_between(d -> 'fixRange' ->> 0, 0, 100000000);
  new.fix_end := private.try_int_between(d -> 'fixRange' ->> 1, 0, 100000000);
  return new;
end $$;

create trigger laps_20_derive before insert or update on public.laps
  for each row execute function private.laps_derive();

-- ================================================================== devices (boîtiers KartBox)
create table public.devices (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (private.is_uuid_text(id)),
  serial text not null check (char_length(serial) <= 64),
  name text check (char_length(name) <= 60),
  hw_rev smallint check (hw_rev between 0 and 255),
  fw_version text check (fw_version ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'),
  protocol_version smallint check (protocol_version between 0 and 255),
  features smallint check (features between 0 and 255),
  last_seen_at bigint,
  created_at timestamptz not null default now(),
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create function private.devices_tombstone()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is not null then
    new.name := null;
    new.fw_version := null;
  end if;
  return new;
end $$;

create trigger devices_10_tombstone before insert or update on public.devices
  for each row execute function private.devices_tombstone();
create trigger devices_30_quota before insert on public.devices
  for each row execute function private.enforce_quota(10);
create trigger devices_touch before insert or update on public.devices
  for each row execute function public.touch_server_updated_at();

-- plusieurs téléphones peuvent créer la même fiche hors ligne (l'app fusionne) : index non unique
create index devices_serial on public.devices (user_id, serial);
create index devices_cursor on public.devices (user_id, server_updated_at, id);
create index devices_tombstones on public.devices (deleted_at) where deleted_at is not null;

alter table public.devices enable row level security;
create policy "own rows: select" on public.devices for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own rows: insert" on public.devices for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own rows: update" on public.devices for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ================================================================== setup_presets (réglages réutilisables)
create table public.setup_presets (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (private.is_uuid_text(id)),
  name text not null check (char_length(name) between 1 and 60),
  kart_id text check (char_length(kart_id) <= 64),
  "values" jsonb not null default '{}'::jsonb check (pg_column_size("values") <= 16384),
  created_at timestamptz not null default now(),
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create function private.setup_presets_tombstone()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is not null then
    new."values" := '{}'::jsonb;
  end if;
  return new;
end $$;

create trigger setup_presets_10_tombstone before insert or update on public.setup_presets
  for each row execute function private.setup_presets_tombstone();
create trigger setup_presets_30_quota before insert on public.setup_presets
  for each row execute function private.enforce_quota(200);
create trigger setup_presets_touch before insert or update on public.setup_presets
  for each row execute function public.touch_server_updated_at();

create index setup_presets_cursor on public.setup_presets (user_id, server_updated_at, id);
create index setup_presets_kart on public.setup_presets (user_id, kart_id);
create index setup_presets_tombstones on public.setup_presets (deleted_at) where deleted_at is not null;

alter table public.setup_presets enable row level security;
create policy "own rows: select" on public.setup_presets for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own rows: insert" on public.setup_presets for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own rows: update" on public.setup_presets for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ================================================================== droits
-- anon n'a rien (les privilèges par défaut de Supabase lui donnent tout sur les nouvelles tables)
revoke all on public.devices, public.setup_presets from anon;
-- ni TRUNCATE, ni REFERENCES, ni TRIGGER pour les clients : seul le droit de lire / écrire sous RLS
revoke truncate, references, trigger on
  public.profiles, public.tracks, public.karts, public.sessions, public.laps, public.setups,
  public.devices, public.setup_presets
  from anon, authenticated;

-- fonctions de trigger : jamais appelées par un client (un trigger s'exécute sans droit EXECUTE)
revoke all on function
  private.enforce_quota(), private.tracks_tombstone(), private.tracks_derive(),
  private.karts_tombstone(), private.karts_derive(), private.sessions_tombstone(),
  private.sessions_derive(), private.sessions_after_change(), private.laps_derive(),
  private.devices_tombstone(), private.setup_presets_tombstone()
  from public, anon, authenticated;
