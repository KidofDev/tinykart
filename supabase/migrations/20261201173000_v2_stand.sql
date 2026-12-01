-- Chrono Karting — backend v2, migration 8 : mode stand (sessions en direct)
-- (docs/backend/DATA_MODEL.md §2.12, §3.7).
--
-- Seules les ACCRÉDITATIONS sont en base : qui peut écouter / écrire sur le canal Realtime privé
-- `stand:<live_session_id>`. Aucun message, aucune position n'est stocké. Les politiques
-- `realtime.messages` (migration `*_realtime_*`, api) s'appuient sur `private.can_access_stand`.
-- Erreurs métier : exception P0001 dont le message est le code.

create table public.live_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  code text not null check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  session_id text,
  track_name text check (char_length(track_name) <= 80),
  status text not null default 'open' check (status in ('open', 'ended')),
  max_members smallint not null default 5 check (max_members between 1 and 10),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '12 hours',
  ended_at timestamptz
);
-- un code ne désigne qu'une session ouverte à la fois
create unique index live_sessions_open_code on public.live_sessions (code) where status = 'open';
create index live_sessions_owner on public.live_sessions (owner_id);
create index live_sessions_expires on public.live_sessions (expires_at);

create table public.live_session_members (
  live_session_id uuid not null references public.live_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (live_session_id, user_id)
);
create index live_session_members_user on public.live_session_members (user_id);

-- Les politiques de chaque table lisent l'autre : on passe par des fonctions security definer
-- (sinon « infinite recursion detected in policy »).
create function private.is_stand_owner(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.live_sessions s where s.id = p_id and s.owner_id = (select auth.uid()))
$$;
create function private.is_stand_member(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.live_session_members m
                 where m.live_session_id = p_id and m.user_id = (select auth.uid()))
$$;

alter table public.live_sessions enable row level security;
alter table public.live_session_members enable row level security;
create policy "live sessions: select" on public.live_sessions for select to authenticated
  using (owner_id = (select auth.uid()) or (select private.is_stand_member(id)));
create policy "live members: select" on public.live_session_members for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_stand_owner(live_session_id)));
-- écritures : RPC seulement
revoke all on public.live_sessions, public.live_session_members from anon, authenticated;
grant select on public.live_sessions, public.live_session_members to authenticated;

-- Accès au canal Realtime `stand:<uuid>` : session ouverte, non expirée, et moi propriétaire ou membre.
create function private.can_access_stand(p_topic text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select true
     from public.live_sessions s
     where p_topic like 'stand:%'
       and s.id = private.try_uuid(substr(p_topic, 7))
       and s.status = 'open' and s.expires_at > now()
       and (s.owner_id = (select auth.uid())
            or exists (select 1 from public.live_session_members m
                       where m.live_session_id = s.id and m.user_id = (select auth.uid())))),
    false)
$$;

-- ------------------------------------------------------------------ compteurs d'essais (sans lever)
-- Une exception annule la transaction, donc aussi un compteur de ÉCHECS : ces deux fonctions
-- permettent de compter un échec puis de répondre normalement.
create function private.rate_limit_exceeded(p_action text, p_max int, p_window interval)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select r.hits >= p_max from private.rate_limits r
                   where r.user_id = (select auth.uid()) and r.action = p_action
                     and r.window_start = date_bin(p_window, now(), timestamptz '2000-01-01 00:00:00+00')),
                  false)
$$;
create function private.count_rate_limit(p_action text, p_window interval)
returns void language sql security definer set search_path = '' as $$
  insert into private.rate_limits as r (user_id, action, window_start, hits)
    values ((select auth.uid()), p_action, date_bin(p_window, now(), timestamptz '2000-01-01 00:00:00+00'), 1)
    on conflict (user_id, action, window_start) do update set hits = r.hits + 1
$$;

-- ------------------------------------------------------------------ RPC
-- Code à 6 caractères sans I, O, 0, 1 (32 symboles : octets uniformes de gen_random_uuid()).
create function private.new_stand_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  code text := '';
  i int;
begin
  for i in 0..5 loop
    code := code || substr(alphabet, 1 + (get_byte(bytes, i) % 32), 1);
  end loop;
  return code;
end $$;

-- Ouvre une session en direct (termine mes sessions ouvertes). Erreur : rate_limited (10 par jour).
create function public.create_live_session(p_session_id text default null, p_track_name text default null)
returns table (id uuid, code text, topic text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  new_id uuid;
  new_code text;
  new_exp timestamptz;
  attempt int := 0;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  perform private.hit_rate_limit('create_live_session', 10, interval '1 day');
  update public.live_sessions set status = 'ended', ended_at = now()
    where owner_id = uid and status = 'open';
  loop
    attempt := attempt + 1;
    begin
      insert into public.live_sessions (owner_id, code, session_id, track_name)
        values (uid, private.new_stand_code(), left(p_session_id, 64), left(nullif(btrim(p_track_name), ''), 80))
        returning live_sessions.id, live_sessions.code, live_sessions.expires_at
        into new_id, new_code, new_exp;
      exit;
    exception when unique_violation then
      if attempt >= 8 then
        raise;
      end if;
    end;
  end loop;
  return query select new_id, new_code, 'stand:' || new_id::text, new_exp;
end $$;

-- Rejoint une session par son code (compte requis). Contrat :
--   • code inconnu, expiré, terminé, ou blocage entre nous → AUCUNE ligne (indiscernables), et l'échec
--     est compté : 10 échecs par heure, puis exception rate_limited ;
--   • session pleine → exception full ; propriétaire qui rejoint sa propre session → ligne renvoyée.
create function public.join_live_session(p_code text)
returns table (id uuid, topic text, owner_username text, track_name text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  s public.live_sessions%rowtype;
  n int;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if private.rate_limit_exceeded('join_live_fail', 10, interval '1 hour') then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  select * into s from public.live_sessions l
    where l.code = upper(btrim(coalesce(p_code, ''))) and l.status = 'open' and l.expires_at > now()
      and not exists (select 1 from public.friendships f
                      where f.status = 'blocked' and f.user_low = least(uid, l.owner_id)
                        and f.user_high = greatest(uid, l.owner_id));
  if not found then
    perform private.count_rate_limit('join_live_fail', interval '1 hour');
    return;
  end if;
  if s.owner_id <> uid then
    select count(*) into n from public.live_session_members m where m.live_session_id = s.id;
    if n >= s.max_members
       and not exists (select 1 from public.live_session_members m where m.live_session_id = s.id and m.user_id = uid) then
      raise exception 'full' using errcode = 'P0001';
    end if;
    insert into public.live_session_members (live_session_id, user_id) values (s.id, uid)
      on conflict do nothing;
  end if;
  return query
    select s.id, 'stand:' || s.id::text, (select p.username from public.profiles p where p.id = s.owner_id),
           s.track_name, s.expires_at;
end $$;

create function public.leave_live_session(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  delete from public.live_session_members where live_session_id = p_id and user_id = auth.uid();
end $$;

-- Termine ma session. Erreur : not_found.
create function public.end_live_session(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  update public.live_sessions set status = 'ended', ended_at = now()
    where id = p_id and owner_id = auth.uid() and status = 'open';
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
end $$;

-- Exclut un membre de ma session. Erreur : not_found.
create function public.kick_live_member(p_id uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  delete from public.live_session_members m
    using public.live_sessions s
    where s.id = p_id and s.owner_id = auth.uid() and m.live_session_id = s.id and m.user_id = p_user;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
end $$;

-- Bloquer retire aussi chacun des sessions en direct de l'autre (redéfinit la fonction de `v2_social`).
create or replace function public.block_user(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_user is null or p_user = uid or not exists (select 1 from auth.users where id = p_user) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  insert into public.friendships (user_low, user_high, requested_by, status, blocked_by)
    values (least(uid, p_user), greatest(uid, p_user), uid, 'blocked', uid)
    on conflict (user_low, user_high) do update
      set status = 'blocked', blocked_by = uid;
  delete from public.live_session_members m
    using public.live_sessions s
    where m.live_session_id = s.id
      and ((s.owner_id = uid and m.user_id = p_user) or (s.owner_id = p_user and m.user_id = uid));
end $$;

-- Entretien (cron `live-sessions-expire`, api) : termine les sessions expirées, supprime celles terminées
-- depuis plus de 7 jours.
create function private.expire_live_sessions()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  n_ended bigint;
  n_deleted bigint;
begin
  update public.live_sessions set status = 'ended', ended_at = coalesce(ended_at, now())
    where status = 'open' and expires_at <= now();
  get diagnostics n_ended = row_count;
  delete from public.live_sessions
    where status = 'ended' and coalesce(ended_at, expires_at) < now() - interval '7 days';
  get diagnostics n_deleted = row_count;
  return jsonb_build_object('ended', n_ended, 'deleted', n_deleted);
end $$;

-- ------------------------------------------------------------------ droits
revoke all on function
  private.is_stand_owner(uuid), private.is_stand_member(uuid), private.can_access_stand(text),
  private.rate_limit_exceeded(text, int, interval), private.count_rate_limit(text, interval),
  private.new_stand_code(), private.expire_live_sessions()
  from public, anon, authenticated;
grant execute on function
  private.is_stand_owner(uuid), private.is_stand_member(uuid), private.can_access_stand(text)
  to authenticated;

revoke all on function
  public.create_live_session(text, text), public.join_live_session(text), public.leave_live_session(uuid),
  public.end_live_session(uuid), public.kick_live_member(uuid, uuid)
  from public, anon;
grant execute on function
  public.create_live_session(text, text), public.join_live_session(text), public.leave_live_session(uuid),
  public.end_live_session(uuid), public.kick_live_member(uuid, uuid)
  to authenticated;
