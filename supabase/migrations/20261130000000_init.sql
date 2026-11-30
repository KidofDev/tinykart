-- Chrono Karting — cloud backup & sync schema (v1).
-- Every row belongs to one user (user_id = auth.uid()); Row Level Security enforces it on every
-- table. The client never sees another user's data and never holds the service_role key.
--
-- Conflict rule (see app/src/services/contracts.ts SyncService): last modified wins on the
-- client clock `updated_at` (epoch ms). Deletions are tombstones (`deleted_at`). Clients pull
-- with the server cursor `server_updated_at`, set by trigger, never by the client.

-- ------------------------------------------------------------------ helpers
create or replace function public.touch_server_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.server_updated_at := now();
  return new;
end $$;

-- ------------------------------------------------------------------ profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null default '' check (char_length(first_name) <= 60),
  level text check (level in ('beginner', 'regular', 'advanced', 'competition')),
  kart_type text check (kart_type in ('rental', 'twoStroke', 'fourStroke', 'electric')),
  category text not null default '' check (char_length(category) <= 60),
  units text not null default 'kmh' check (units in ('kmh', 'mph')),
  updated_at bigint not null default 0,
  server_updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ tracks
create table public.tracks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) <= 64),
  -- the timing-core Track object (name, start gate, splits, outline, length, …)
  data jsonb not null,
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- ------------------------------------------------------------------ sessions
create table public.sessions (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) <= 64),
  track_id text,
  started_at bigint not null,
  -- SessionSummary without laps (name, source, best lap, theoretical, consistency, …)
  summary jsonb not null,
  -- raw GPS fixes (and IMU) as gzip + base64 JSON, written once when the session is uploaded
  fixes_gz text check (fixes_gz is null or char_length(fixes_gz) <= 20000000),
  imu_gz text check (imu_gz is null or char_length(imu_gz) <= 20000000),
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.laps (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id text not null,
  n int not null,
  data jsonb not null,
  primary key (user_id, session_id, n),
  foreign key (user_id, session_id) references public.sessions (user_id, id) on delete cascade
);

create table public.setups (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id text not null,
  data jsonb not null,
  updated_at bigint not null,
  server_updated_at timestamptz not null default now(),
  primary key (user_id, session_id),
  foreign key (user_id, session_id) references public.sessions (user_id, id) on delete cascade
);

-- karts are small and part of the setup context
create table public.karts (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) <= 64),
  data jsonb not null,
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index tracks_cursor on public.tracks (user_id, server_updated_at);
create index sessions_cursor on public.sessions (user_id, server_updated_at);
create index setups_cursor on public.setups (user_id, server_updated_at);
create index karts_cursor on public.karts (user_id, server_updated_at);

create trigger profiles_touch before insert or update on public.profiles
  for each row execute function public.touch_server_updated_at();
create trigger tracks_touch before insert or update on public.tracks
  for each row execute function public.touch_server_updated_at();
create trigger sessions_touch before insert or update on public.sessions
  for each row execute function public.touch_server_updated_at();
create trigger setups_touch before insert or update on public.setups
  for each row execute function public.touch_server_updated_at();
create trigger karts_touch before insert or update on public.karts
  for each row execute function public.touch_server_updated_at();

-- ------------------------------------------------------------------ row level security
alter table public.profiles enable row level security;
alter table public.tracks enable row level security;
alter table public.sessions enable row level security;
alter table public.laps enable row level security;
alter table public.setups enable row level security;
alter table public.karts enable row level security;

-- profiles: own row only
create policy "own profile: select" on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "own profile: insert" on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);
create policy "own profile: update" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "own profile: delete" on public.profiles for delete to authenticated
  using ((select auth.uid()) = id);

-- the same four policies on every user_id table
do $$
declare t text;
begin
  foreach t in array array['tracks', 'sessions', 'laps', 'setups', 'karts'] loop
    execute format('create policy "own rows: select" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('create policy "own rows: insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "own rows: update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "own rows: delete" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- anon gets nothing at all
revoke all on public.profiles, public.tracks, public.sessions, public.laps, public.setups, public.karts from anon;

-- ------------------------------------------------------------------ profile row on sign-up
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------------ last-writer-wins push
-- Upserts one row only if it is newer than what the server holds (client updated_at).
-- security invoker: runs with the caller's rights, so RLS applies to every statement.
create or replace function public.sync_upsert(
  entity text, row_id text, payload jsonb, row_updated_at bigint, row_deleted_at bigint default null
)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  n int := 0;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if entity = 'track' then
    insert into public.tracks as t (user_id, id, data, updated_at, deleted_at)
      values (uid, row_id, payload, row_updated_at, row_deleted_at)
      on conflict (user_id, id) do update
        set data = excluded.data, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
        where t.updated_at < excluded.updated_at;
    get diagnostics n = row_count;
  elsif entity = 'kart' then
    insert into public.karts as k (user_id, id, data, updated_at, deleted_at)
      values (uid, row_id, payload, row_updated_at, row_deleted_at)
      on conflict (user_id, id) do update
        set data = excluded.data, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
        where k.updated_at < excluded.updated_at;
    get diagnostics n = row_count;
  elsif entity = 'session' then
    insert into public.sessions as s
        (user_id, id, track_id, started_at, summary, fixes_gz, imu_gz, updated_at, deleted_at)
      values (uid, row_id, payload->>'trackId', coalesce((payload->>'startedAt')::bigint, 0),
              coalesce(payload->'summary', '{}'::jsonb), payload->>'fixesGz', payload->>'imuGz',
              row_updated_at, row_deleted_at)
      on conflict (user_id, id) do update
        set track_id = excluded.track_id, summary = excluded.summary,
            fixes_gz = coalesce(excluded.fixes_gz, s.fixes_gz),
            imu_gz = coalesce(excluded.imu_gz, s.imu_gz),
            updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
        where s.updated_at < excluded.updated_at;
    get diagnostics n = row_count;
    if n > 0 and row_deleted_at is null and payload ? 'laps' then
      delete from public.laps where user_id = uid and session_id = row_id;
      insert into public.laps (user_id, session_id, n, data)
        select uid, row_id, (l->>'n')::int, l from jsonb_array_elements(payload->'laps') l;
    end if;
    if n > 0 and row_deleted_at is null and payload ? 'setup' then
      insert into public.setups as st (user_id, session_id, data, updated_at)
        values (uid, row_id, payload->'setup', row_updated_at)
        on conflict (user_id, session_id) do update
          set data = excluded.data, updated_at = excluded.updated_at
          where st.updated_at < excluded.updated_at;
    end if;
  elsif entity = 'profile' then
    insert into public.profiles as p (id, first_name, level, kart_type, category, units, updated_at)
      values (uid, coalesce(payload->>'firstName', ''), payload->>'level', payload->>'kartType',
              coalesce(payload->>'category', ''), coalesce(payload->>'units', 'kmh'), row_updated_at)
      on conflict (id) do update
        set first_name = excluded.first_name, level = excluded.level, kart_type = excluded.kart_type,
            category = excluded.category, units = excluded.units, updated_at = excluded.updated_at
        where p.updated_at < excluded.updated_at;
    get diagnostics n = row_count;
  else
    raise exception 'unknown entity %', entity using errcode = '22023';
  end if;
  return n > 0;
end $$;

-- ------------------------------------------------------------------ account deletion (in-app)
-- Deletes the caller's auth user; every table cascades. No service_role key on the device:
-- the function is security definer (owner postgres) and can only ever delete auth.uid().
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  delete from auth.users where id = uid;
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
revoke all on function public.sync_upsert(text, text, jsonb, bigint, bigint) from public, anon;
grant execute on function public.sync_upsert(text, text, jsonb, bigint, bigint) to authenticated;
