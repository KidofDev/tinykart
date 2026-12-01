-- Chrono Karting — backend v2, migration 7 : tours vérifiés et classements
-- (docs/backend/DATA_MODEL.md §2.9, §2.10, §3.5).
--
-- Les vérifications sont écrites par le SERVEUR seul (Edge Function `verify-lap`, clé secrète, via
-- `record_verifications`). Les classements lisent `private.leaderboard_best`, jamais les tables
-- des pilotes : aucune politique de lecture croisée, uniquement des fonctions security definer qui
-- ne renvoient que pseudo + temps.

-- ------------------------------------------------------------------ lap_verifications
create table public.lap_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id text not null,
  lap_n int not null,
  public_track_id uuid not null references public.public_tracks (id) on delete cascade,
  geometry_version int not null,
  status text not null check (status in ('verified', 'rejected')),
  reason text check (reason in ('mismatch', 'lap_count', 'gap', 'speed', 'accuracy', 'replay_source',
                                 'no_trace', 'track_not_public', 'invalid_lap')),
  time_ms int check (time_ms between 1 and 3600000),
  client_time_ms int,
  sector_ms int[],
  kart_type text not null default 'unknown',
  rental_number text,
  driven_at timestamptz not null,
  trace_sha256 text not null check (trace_sha256 ~ '^[0-9a-f]{64}$'),
  algo_version text not null,
  verified_at timestamptz not null default now(),
  unique (user_id, session_id, lap_n),
  foreign key (user_id, session_id) references public.sessions (user_id, id) on delete cascade,
  check (status <> 'verified' or time_ms is not null)
);
create index lap_verifications_track on public.lap_verifications (public_track_id, status, time_ms);
create index lap_verifications_user on public.lap_verifications (user_id, verified_at desc);
create index lap_verifications_key
  on public.lap_verifications (public_track_id, user_id, kart_type) where status = 'verified';

alter table public.lap_verifications enable row level security;
create policy "own verifications: select" on public.lap_verifications for select to authenticated
  using ((select auth.uid()) = user_id);
-- aucune politique I/U/D : seul le serveur écrit
revoke all on public.lap_verifications from anon, authenticated;
grant select on public.lap_verifications to authenticated;

-- ------------------------------------------------------------------ leaderboard_best (interne)
create table private.leaderboard_best (
  public_track_id uuid not null references public.public_tracks (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kart_type text not null,
  month date not null,
  best_time_ms int not null,
  verification_id uuid not null,
  driven_at timestamptz not null,
  primary key (public_track_id, user_id, kart_type, month)
);
create index leaderboard_best_rank on private.leaderboard_best (public_track_id, month, best_time_ms);
create index leaderboard_best_user on private.leaderboard_best (user_id);
alter table private.leaderboard_best enable row level security;
revoke all on private.leaderboard_best from public, anon, authenticated;

-- mois « classement » : le 1er du mois au fuseau Europe/Paris
create function private.leaderboard_month(ts timestamptz)
returns date language sql immutable parallel safe set search_path = '' as $$
  select date_trunc('month', ts at time zone 'Europe/Paris')::date
$$;

-- Recalcule UNE clé du classement depuis les vérifications (seules comptent les vérifiées de la
-- version courante de la géométrie du circuit).
create function private.refresh_leaderboard_key(p_track uuid, p_user uuid, p_kart_type text, p_month date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from private.leaderboard_best
    where public_track_id = p_track and user_id = p_user and kart_type = p_kart_type and month = p_month;
  -- utilisateur ou circuit en cours de suppression (cascade) : rien à reconstruire
  if not exists (select 1 from auth.users where id = p_user)
     or not exists (select 1 from public.public_tracks where id = p_track) then
    return;
  end if;
  insert into private.leaderboard_best
      (public_track_id, user_id, kart_type, month, best_time_ms, verification_id, driven_at)
    select v.public_track_id, v.user_id, v.kart_type, p_month, v.time_ms, v.id, v.driven_at
    from public.lap_verifications v
    join public.public_tracks t on t.id = v.public_track_id and t.geometry_version = v.geometry_version
    where v.public_track_id = p_track and v.user_id = p_user and v.kart_type = p_kart_type
      and v.status = 'verified' and private.leaderboard_month(v.driven_at) = p_month
    order by v.time_ms, v.driven_at
    limit 1;
end $$;

create function private.lap_verifications_after()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.refresh_leaderboard_key(old.public_track_id, old.user_id, old.kart_type,
                                            private.leaderboard_month(old.driven_at));
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform private.refresh_leaderboard_key(new.public_track_id, new.user_id, new.kart_type,
                                            private.leaderboard_month(new.driven_at));
  end if;
  return null;
end $$;

create trigger lap_verifications_leaderboard after insert or update or delete on public.lap_verifications
  for each row execute function private.lap_verifications_after();

-- Les portes du circuit ont changé (version +1) : les vérifications d'une autre version sortent du classement.
create function private.public_tracks_after_geometry()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.leaderboard_best where public_track_id = new.id;
  insert into private.leaderboard_best
      (public_track_id, user_id, kart_type, month, best_time_ms, verification_id, driven_at)
    select distinct on (v.user_id, v.kart_type, private.leaderboard_month(v.driven_at))
           v.public_track_id, v.user_id, v.kart_type, private.leaderboard_month(v.driven_at),
           v.time_ms, v.id, v.driven_at
    from public.lap_verifications v
    where v.public_track_id = new.id and v.status = 'verified' and v.geometry_version = new.geometry_version
    order by v.user_id, v.kart_type, private.leaderboard_month(v.driven_at), v.time_ms, v.driven_at;
  return null;
end $$;

create trigger public_tracks_geometry after update of geometry_version on public.public_tracks
  for each row when (old.geometry_version is distinct from new.geometry_version)
  execute function private.public_tracks_after_geometry();

-- Reconstruction complète (cron nocturne `leaderboard-rebuild`, ou après une correction).
create function private.rebuild_leaderboard()
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  n bigint;
begin
  delete from private.leaderboard_best;
  insert into private.leaderboard_best
      (public_track_id, user_id, kart_type, month, best_time_ms, verification_id, driven_at)
    select distinct on (v.public_track_id, v.user_id, v.kart_type, private.leaderboard_month(v.driven_at))
           v.public_track_id, v.user_id, v.kart_type, private.leaderboard_month(v.driven_at),
           v.time_ms, v.id, v.driven_at
    from public.lap_verifications v
    join public.public_tracks t on t.id = v.public_track_id and t.geometry_version = v.geometry_version
    where v.status = 'verified'
    order by v.public_track_id, v.user_id, v.kart_type, private.leaderboard_month(v.driven_at),
             v.time_ms, v.driven_at;
  get diagnostics n = row_count;
  return n;
end $$;

-- ------------------------------------------------------------------ session : une tombe ou une
-- nouvelle trace invalide les vérifications (redéfinit la fonction de la migration `v2_sync_tables`)
create or replace function private.sessions_after_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null and (tg_op = 'INSERT' or old.deleted_at is null) then
    delete from public.laps where user_id = new.user_id and session_id = new.id;
    delete from public.setups where user_id = new.user_id and session_id = new.id;
    delete from public.lap_verifications where user_id = new.user_id and session_id = new.id;
    if tg_op = 'UPDATE' and old.trace_path is not null then
      insert into private.storage_deletions (bucket, path, reason)
        values ('traces', old.trace_path, 'session_deleted')
        on conflict (bucket, path) do nothing;
    end if;
  elsif tg_op = 'UPDATE' and new.trace_sha256 is distinct from old.trace_sha256 then
    delete from public.lap_verifications where user_id = new.user_id and session_id = new.id;
  end if;
  return null;
end $$;

-- ------------------------------------------------------------------ record_verifications (serveur)
-- Remplace, en une transaction, les vérifications d'une session. `p_rows` : tableau de
--   { lap_n, public_track_id, geometry_version, status, reason?, time_ms?, client_time_ms?, sector_ms?,
--     trace_sha256, algo_version }
-- Le type de kart, le numéro de location et la date viennent de la session (pas de l'appelant).
-- La trace vérifiée doit être celle qui est rattachée à la session. Renvoie le nombre de lignes écrites.
-- Erreurs : not_found (session absente ou supprimée), trace_changed (empreinte différente), invalid.
create function private.record_verifications(p_user uuid, p_session text, p_rows jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  s public.sessions%rowtype;
  k_type text;
  k_rental text;
  k_center uuid;
  n int := 0;
  r jsonb;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 1000 then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  select * into s from public.sessions where user_id = p_user and id = p_session and deleted_at is null;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if s.started_on is null then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  select kt.kart_type, kt.rental_number, kt.center_track_id into k_type, k_rental, k_center
    from public.karts kt
    where kt.user_id = p_user and kt.id = s.kart_id and kt.deleted_at is null;
  k_type := coalesce(k_type, (select p.kart_type from public.profiles p where p.id = p_user), 'unknown');

  delete from public.lap_verifications where user_id = p_user and session_id = p_session;
  for r in select e.value from jsonb_array_elements(p_rows) as e(value) loop
    if r ->> 'trace_sha256' is distinct from s.trace_sha256 then
      raise exception 'trace_changed' using errcode = 'P0001';
    end if;
    insert into public.lap_verifications
        (user_id, session_id, lap_n, public_track_id, geometry_version, status, reason, time_ms,
         client_time_ms, sector_ms, kart_type, rental_number, driven_at, trace_sha256, algo_version)
      values (
        p_user, p_session, (r ->> 'lap_n')::int, (r ->> 'public_track_id')::uuid,
        (r ->> 'geometry_version')::int, r ->> 'status', r ->> 'reason',
        (r ->> 'time_ms')::int, (r ->> 'client_time_ms')::int,
        case when jsonb_typeof(r -> 'sector_ms') = 'array'
             then array(select (x.value)::int from jsonb_array_elements_text(r -> 'sector_ms') with ordinality as x(value, ord) order by x.ord) end,
        k_type,
        case when k_center is not null and k_center = (r ->> 'public_track_id')::uuid then k_rental end,
        s.started_on, s.trace_sha256, coalesce(r ->> 'algo_version', 'unknown'));
    n := n + 1;
  end loop;
  return n;
exception
  when invalid_text_representation or numeric_value_out_of_range or not_null_violation
       or check_violation or foreign_key_violation or invalid_parameter_value then
    raise exception 'invalid' using errcode = 'P0001';
end $$;

-- Enveloppe publique pour l'Edge Function `verify-lap` (appel RPC avec la clé secrète) :
-- réservée à `service_role`, jamais aux clients.
create function public.record_verifications(p_user uuid, p_session text, p_rows jsonb)
returns int language sql security invoker set search_path = '' as $$
  select private.record_verifications(p_user, p_session, p_rows)
$$;

-- ------------------------------------------------------------------ get_leaderboard
-- Classement d'un circuit public (pseudo uniquement : ni prénom, ni avatar, ni identifiant).
--   p_scope  : 'all' (profils publics avec pseudo + moi) | 'friends' (amis acceptés + moi)
--   p_period : 'all' (tous temps) | 'month' (mois courant, Europe/Paris)
--   p_kart_type : NULL = tous types (meilleur temps par pilote)
-- Les pilotes bloqués (dans un sens ou l'autre) sont exclus. Rang dense sur le temps ; égalité :
-- le plus ancien d'abord. Ma ligne est ajoutée en fin de page si elle n'y figure pas (`is_me`).
-- Erreurs : invalid (paramètre hors liste).
create function public.get_leaderboard(
  p_track uuid, p_scope text default 'all', p_period text default 'all',
  p_kart_type text default null, p_limit int default 50, p_offset int default 0
)
returns table (
  rank int, username text, time_ms int, kart_type text, driven_at timestamptz,
  is_me boolean, is_friend boolean
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  lim int := least(greatest(coalesce(p_limit, 50), 1), 100);
  off int := greatest(coalesce(p_offset, 0), 0);
  cur_month date := private.leaderboard_month(now());
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_scope not in ('all', 'friends') or p_period not in ('all', 'month') then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  return query
  with best as (
    select distinct on (b.user_id) b.user_id, b.kart_type, b.best_time_ms, b.driven_at
    from private.leaderboard_best b
    join public.public_tracks t on t.id = b.public_track_id and t.status in ('public', 'verified')
    where b.public_track_id = p_track
      and (p_period = 'all' or b.month = cur_month)
      and (p_kart_type is null or b.kart_type = p_kart_type)
    order by b.user_id, b.best_time_ms, b.driven_at
  ),
  visible as (
    select b.user_id, b.kart_type, b.best_time_ms, b.driven_at, p.username,
           (b.user_id = uid) as is_me,
           exists (select 1 from public.friendships f
                   where f.status = 'accepted' and f.user_low = least(uid, b.user_id)
                     and f.user_high = greatest(uid, b.user_id)) as is_friend
    from best b
    join public.profiles p on p.id = b.user_id
    where not exists (select 1 from public.friendships f
                      where f.status = 'blocked' and f.user_low = least(uid, b.user_id)
                        and f.user_high = greatest(uid, b.user_id))
  ),
  scoped as (
    select v.* from visible v
    where v.is_me
       or (p_scope = 'all' and v.username is not null
           and exists (select 1 from public.profiles q where q.id = v.user_id and q.is_public))
       or (p_scope = 'friends' and v.is_friend)
  ),
  ranked as (
    select dense_rank() over (order by s.best_time_ms)::int as rnk,
           row_number() over (order by s.best_time_ms, s.driven_at) as rn, s.*
    from scoped s
  )
  select r.rnk, r.username, r.best_time_ms, r.kart_type, r.driven_at, r.is_me, r.is_friend
  from ranked r
  where (r.rn > off and r.rn <= off + lim) or (r.is_me and not (r.rn > off and r.rn <= off + lim))
  order by (r.is_me and not (r.rn > off and r.rn <= off + lim)), r.rn;
end $$;

-- ------------------------------------------------------------------ get_rental_kart_ranking
-- Karts de location d'un centre (circuit public vérifié) : agrégat ANONYME sur tous les tours vérifiés
-- du centre, pour les numéros roulés par au moins 3 pilotes distincts (aucun pseudo).
create function public.get_rental_kart_ranking(p_track uuid, p_period text default 'all')
returns table (rental_number text, drivers int, laps int, best_time_ms int, median_best_ms int)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  cur_month date := private.leaderboard_month(now());
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_period not in ('all', 'month') then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  return query
  with laps as (
    select v.rental_number, v.user_id, v.time_ms
    from public.lap_verifications v
    join public.public_tracks t on t.id = v.public_track_id and t.geometry_version = v.geometry_version
    where v.public_track_id = p_track and v.status = 'verified' and v.rental_number is not null
      and (p_period = 'all' or private.leaderboard_month(v.driven_at) = cur_month)
  ),
  per_driver as (
    select l.rental_number, l.user_id, min(l.time_ms) as best_ms from laps l group by 1, 2
  )
  select d.rental_number, count(*)::int,
         (select count(*)::int from laps l where l.rental_number = d.rental_number),
         min(d.best_ms)::int,
         round(percentile_cont(0.5) within group (order by d.best_ms))::int
  from per_driver d
  group by d.rental_number
  having count(*) >= 3
  order by 5, d.rental_number;
end $$;

-- ------------------------------------------------------------------ droits
revoke all on function
  private.leaderboard_month(timestamptz), private.refresh_leaderboard_key(uuid, uuid, text, date),
  private.lap_verifications_after(), private.public_tracks_after_geometry(),
  private.rebuild_leaderboard(), private.record_verifications(uuid, text, jsonb)
  from public, anon, authenticated;
-- fonction pure, utilisée dans des triggers invoker éventuels
grant execute on function private.leaderboard_month(timestamptz) to authenticated;

revoke all on function public.record_verifications(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.record_verifications(uuid, text, jsonb) to service_role;
-- le wrapper est invoker : service_role doit pouvoir appeler la fonction privée
grant execute on function private.record_verifications(uuid, text, jsonb) to service_role;

revoke all on function
  public.get_leaderboard(uuid, text, text, text, int, int), public.get_rental_kart_ranking(uuid, text)
  from public, anon;
grant execute on function
  public.get_leaderboard(uuid, text, text, text, int, int), public.get_rental_kart_ranking(uuid, text)
  to authenticated;
