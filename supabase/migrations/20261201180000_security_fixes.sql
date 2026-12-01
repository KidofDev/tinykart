-- Chrono Karting — corrections de l'audit de sécurité (docs/backend/SECURITY.md) : S1, S2, S3, S6, S7
-- (partiel), S8, S11. Nouvelle migration : les précédentes restent telles que publiées.
--
-- S1  saturation de la base par les blobs v1 (`fixes_gz` / `imu_gz`) ;
-- S2  `block_user` ne doit jamais écraser un blocage posé par l'autre ;
-- S3  quota contourné par résurrection de tombes ;
-- S6  `driven_at` des classements arrondi au jour ;
-- S7  `block_user` ne sert plus d'oracle d'existence d'un uuid ;
-- S8  `publish_track` ne publie qu'une liste blanche de champs ;
-- S11 export des amis sans les blocages posés par les autres.

-- ================================================================== S1 — blobs v1
-- Plafond de 2 millions de caractères (≈ 2 Mo) par blob (la contrainte v1 de 20 M reste, plus large).
alter table public.sessions
  add constraint sessions_fixes_gz_size check (char_length(fixes_gz) <= 2000000) not valid,
  add constraint sessions_imu_gz_size check (char_length(imu_gz) <= 2000000) not valid;

-- Plus d'écriture directe des blobs par PostgREST : seul le chemin sync_upsert (apply_change →
-- private.set_legacy_blobs) les écrit, avec un quota d'octets par utilisateur.
revoke insert (fixes_gz, imu_gz), update (fixes_gz, imu_gz) on public.sessions from authenticated;

-- Écrit les blobs v1 d'UNE session de l'appelant (security definer : la colonne est fermée au client).
-- Erreurs : too_large (> 2 M caractères), quota_exceeded (> 40 Mo de blobs v1 vivants par utilisateur).
create function private.set_legacy_blobs(p_session text, p_fixes text, p_imu text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  used bigint;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if char_length(p_fixes) > 2000000 or char_length(p_imu) > 2000000 then
    raise exception 'too_large' using errcode = 'P0001';
  end if;
  if p_fixes is null and p_imu is null then
    return;
  end if;
  select coalesce(sum(coalesce(octet_length(s.fixes_gz), 0) + coalesce(octet_length(s.imu_gz), 0)), 0)
    into used
    from public.sessions s where s.user_id = uid and s.id <> p_session;
  if used + coalesce(octet_length(p_fixes), 0) + coalesce(octet_length(p_imu), 0) > 41943040 then
    raise exception 'quota_exceeded' using errcode = 'P0001';
  end if;
  update public.sessions s
    set fixes_gz = coalesce(p_fixes, s.fixes_gz), imu_gz = coalesce(p_imu, s.imu_gz)
    where s.user_id = uid and s.id = p_session and s.deleted_at is null;
end $$;
revoke all on function private.set_legacy_blobs(text, text, text) from public, anon, authenticated;
grant execute on function private.set_legacy_blobs(text, text, text) to authenticated;

create or replace function private.apply_change(
  p_entity text, p_id text, p_payload jsonb, p_updated_at bigint, p_deleted_at bigint,
  p_legacy boolean default false
)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  changed int := 0;
  dead boolean := p_deleted_at is not null;
  pl jsonb := case when jsonb_typeof(p_payload) = 'object' then p_payload else '{}'::jsonb end;
  su jsonb;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if char_length(p_id) > 64 then
    raise exception 'row id too long' using errcode = '22023';
  end if;

  if p_entity = 'track' then
    insert into public.tracks as t (user_id, id, data, updated_at, deleted_at)
      values (uid, p_id, case when dead then '{}'::jsonb else coalesce(p_payload, '{}'::jsonb) end,
              p_updated_at, p_deleted_at)
      on conflict (user_id, id) do update
        set data = excluded.data, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
        where t.updated_at < excluded.updated_at;
    get diagnostics changed = row_count;

  elsif p_entity = 'kart' then
    insert into public.karts as k (user_id, id, data, updated_at, deleted_at)
      values (uid, p_id, case when dead then '{}'::jsonb else coalesce(p_payload, '{}'::jsonb) end,
              p_updated_at, p_deleted_at)
      on conflict (user_id, id) do update
        set data = excluded.data, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
        where k.updated_at < excluded.updated_at;
    get diagnostics changed = row_count;

  elsif p_entity = 'session' then
    insert into public.sessions as s
        (user_id, id, track_id, started_at, summary, updated_at, deleted_at,
         device_id, gps_rate_hz, gps_quality, gps_hacc_median_m)
      values (
        uid, p_id,
        case when dead then null else pl ->> 'trackId' end,
        case when private.try_num(pl ->> 'startedAt') between 0 and 9007199254740991
             then round(private.try_num(pl ->> 'startedAt'))::bigint else 0 end,
        case when dead then '{}'::jsonb else coalesce(pl -> 'summary', '{}'::jsonb) end,
        p_updated_at, p_deleted_at,
        case when dead or p_legacy or char_length(pl ->> 'deviceId') > 64 then null else pl ->> 'deviceId' end,
        case when dead or p_legacy then null else private.try_real_between(pl -> 'gps' ->> 'rateHz', 0, 50) end,
        case when dead or p_legacy or pl -> 'gps' ->> 'quality' not in ('none', 'poor', 'fair', 'good')
             then null else pl -> 'gps' ->> 'quality' end,
        case when dead or p_legacy then null else private.try_real_between(pl -> 'gps' ->> 'hAccMedianM', 0, 100) end)
      on conflict (user_id, id) do update
        set track_id = excluded.track_id,
            started_at = case when excluded.deleted_at is not null then s.started_at
                              else excluded.started_at end,
            summary = excluded.summary,
            -- fixes_gz / imu_gz (v1) ne sont plus écrits ici : colonnes fermées au client, écrites
            -- par private.set_legacy_blobs (taille et quota contrôlés). Une tombe les efface (trigger).
            device_id = case when excluded.deleted_at is not null then null
                             when p_legacy then s.device_id else excluded.device_id end,
            gps_rate_hz = case when excluded.deleted_at is not null then null
                               when p_legacy then s.gps_rate_hz else excluded.gps_rate_hz end,
            gps_quality = case when excluded.deleted_at is not null then null
                               when p_legacy then s.gps_quality else excluded.gps_quality end,
            gps_hacc_median_m = case when excluded.deleted_at is not null then null
                                     when p_legacy then s.gps_hacc_median_m else excluded.gps_hacc_median_m end,
            updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
        where s.updated_at < excluded.updated_at;
    get diagnostics changed = row_count;

    -- les tours sont un agrégat de la session : remplacés en bloc. (Une tombe efface tours et
    -- réglages par le trigger `sessions_90_after`.)
    if changed > 0 and not dead then
      if p_legacy and (pl ? 'fixesGz' or pl ? 'imuGz') then
        perform private.set_legacy_blobs(p_id, pl ->> 'fixesGz', pl ->> 'imuGz');
      end if;
      if jsonb_typeof(pl -> 'laps') = 'array' then
        delete from public.laps where user_id = uid and session_id = p_id;
        insert into public.laps (user_id, session_id, n, data)
          select uid, p_id, k.num, k.val
          from (select private.try_int_between(e.value ->> 'n', 1, 1000) as num, e.value as val
                from jsonb_array_elements(pl -> 'laps') as e(value)
                where jsonb_typeof(e.value) = 'object') k
          where k.num is not null
          on conflict (user_id, session_id, n) do nothing;
      end if;
      -- `setups` (legacy) : toujours écrite pour l'export de l'app v1
      su := coalesce(pl -> 'setup',
                     case when jsonb_typeof(pl -> 'summary' -> 'setup') = 'object' then pl -> 'summary' -> 'setup' end);
      if jsonb_typeof(su) = 'object' and su <> '{}'::jsonb then
        insert into public.setups as st (user_id, session_id, data, updated_at)
          values (uid, p_id, su, p_updated_at)
          on conflict (user_id, session_id) do update
            set data = excluded.data, updated_at = excluded.updated_at
            where st.updated_at < excluded.updated_at;
      end if;
    end if;

  elsif p_entity = 'profile' then
    insert into public.profiles as p (id, first_name, level, kart_type, category, units, language, updated_at)
      values (uid, left(coalesce(pl ->> 'firstName', ''), 60), pl ->> 'level', pl ->> 'kartType',
              left(coalesce(pl ->> 'category', ''), 60), coalesce(pl ->> 'units', 'kmh'),
              coalesce(pl ->> 'language', 'system'), p_updated_at)
      on conflict (id) do update
        set first_name = excluded.first_name, level = excluded.level, kart_type = excluded.kart_type,
            category = excluded.category, units = excluded.units,
            language = case when pl ? 'language' then excluded.language else p.language end,
            updated_at = excluded.updated_at
        where p.updated_at < excluded.updated_at;
    get diagnostics changed = row_count;

  elsif p_entity = 'device' and not p_legacy then
    if not dead and coalesce(pl ->> 'serial', '') = '' then
      raise exception 'invalid' using errcode = '22023';
    end if;
    insert into public.devices as d
        (user_id, id, serial, name, hw_rev, fw_version, protocol_version, features, last_seen_at,
         updated_at, deleted_at)
      values (
        uid, p_id, case when dead then '' else left(pl ->> 'serial', 64) end,
        left(nullif(btrim(pl ->> 'name'), ''), 60),
        private.try_int_between(pl ->> 'hwRev', 0, 255),
        case when pl ->> 'fwVersion' ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$' then pl ->> 'fwVersion' end,
        private.try_int_between(pl ->> 'protocolVersion', 0, 255),
        private.try_int_between(pl ->> 'features', 0, 255),
        case when private.try_num(pl ->> 'lastSeenAt') between 0 and 9007199254740991
             then round(private.try_num(pl ->> 'lastSeenAt'))::bigint end,
        p_updated_at, p_deleted_at)
      on conflict (user_id, id) do update
        set serial = case when excluded.deleted_at is not null then d.serial else excluded.serial end,
            name = excluded.name, hw_rev = excluded.hw_rev, fw_version = excluded.fw_version,
            protocol_version = excluded.protocol_version, features = excluded.features,
            last_seen_at = excluded.last_seen_at,
            updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
        where d.updated_at < excluded.updated_at;
    get diagnostics changed = row_count;

  elsif p_entity = 'setup_preset' and not p_legacy then
    if not dead and char_length(btrim(coalesce(pl ->> 'name', ''))) not between 1 and 60 then
      raise exception 'invalid' using errcode = '22023';
    end if;
    insert into public.setup_presets as sp
        (user_id, id, name, kart_id, "values", updated_at, deleted_at)
      values (
        uid, p_id, case when dead then '-' else btrim(pl ->> 'name') end,
        case when char_length(pl ->> 'kartId') <= 64 then pl ->> 'kartId' end,
        case when dead or jsonb_typeof(pl -> 'values') is distinct from 'object'
             then '{}'::jsonb else pl -> 'values' end,
        p_updated_at, p_deleted_at)
      on conflict (user_id, id) do update
        set name = case when excluded.deleted_at is not null then sp.name else excluded.name end,
            kart_id = excluded.kart_id, "values" = excluded."values",
            updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
        where sp.updated_at < excluded.updated_at;
    get diagnostics changed = row_count;

  else
    raise exception 'unknown entity %', p_entity using errcode = '22023';
  end if;

  return case when changed > 0 then 'applied' else 'stale' end;
end $$;

revoke all on function private.apply_change(text, text, jsonb, bigint, bigint, boolean) from public, anon;
grant execute on function private.apply_change(text, text, jsonb, bigint, bigint, boolean) to authenticated;

-- ================================================================== S3 — quota à l'update
-- Règles (par utilisateur et par table) :
--   • nouvelle clé vivante : moins de `limite` lignes vivantes ;
--   • résurrection (tombe → vivante, par UPDATE ou par upsert) : même contrôle ;
--   • toute nouvelle clé (vivante OU tombe) : au plus 2 × `limite` lignes au total, tombes comprises
--     (les tombes sont purgées à 30 jours).
-- Une mise à jour ordinaire d'une ligne existante passe toujours.
create or replace function private.enforce_quota()
returns trigger language plpgsql set search_path = '' as $$
declare
  lim int := tg_argv[0]::int;
  existing boolean := false;
  existing_dead boolean := false;
  live bigint;
  total bigint;
begin
  if tg_op = 'UPDATE' then
    if not (old.deleted_at is not null and new.deleted_at is null) then
      return new;
    end if;
    existing := true;
    existing_dead := true;
  else
    execute format('select true, deleted_at is not null from %I.%I where user_id = $1 and id = $2',
                   tg_table_schema, tg_table_name)
      into existing, existing_dead using new.user_id, new.id;
    existing := coalesce(existing, false);
    existing_dead := coalesce(existing_dead, false);
    if existing and not (existing_dead and new.deleted_at is null) then
      return new;
    end if;
  end if;

  if not existing then
    execute format('select count(*) from %I.%I where user_id = $1', tg_table_schema, tg_table_name)
      into total using new.user_id;
    if total >= 2 * lim then
      raise exception 'quota_exceeded' using errcode = 'P0001';
    end if;
  end if;
  if new.deleted_at is null then
    execute format('select count(*) from %I.%I where user_id = $1 and deleted_at is null and id <> $2',
                   tg_table_schema, tg_table_name)
      into live using new.user_id, new.id;
    if live >= lim then
      raise exception 'quota_exceeded' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

drop trigger tracks_30_quota on public.tracks;
create trigger tracks_30_quota before insert or update on public.tracks
  for each row execute function private.enforce_quota(200);
drop trigger karts_30_quota on public.karts;
create trigger karts_30_quota before insert or update on public.karts
  for each row execute function private.enforce_quota(100);
drop trigger sessions_30_quota on public.sessions;
create trigger sessions_30_quota before insert or update on public.sessions
  for each row execute function private.enforce_quota(5000);
drop trigger devices_30_quota on public.devices;
create trigger devices_30_quota before insert or update on public.devices
  for each row execute function private.enforce_quota(10);
drop trigger setup_presets_30_quota on public.setup_presets;
create trigger setup_presets_30_quota before insert or update on public.setup_presets
  for each row execute function private.enforce_quota(200);

-- ================================================================== S2 + S7 — block_user
-- Le premier blocage tient : un second `block_user` (de la personne bloquée) ne fait rien, donc son
-- `unblock_user` (qui ne lève que SES blocages) ne peut pas lever celui de l'autre. Un uuid inconnu
-- ou soi-même : silencieux (aucun oracle d'existence).
create or replace function public.block_user(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_user is null or p_user = uid or not exists (select 1 from auth.users where id = p_user) then
    return;
  end if;
  insert into public.friendships (user_low, user_high, requested_by, status, blocked_by)
    values (least(uid, p_user), greatest(uid, p_user), uid, 'blocked', uid)
    on conflict (user_low, user_high) do update
      set status = 'blocked', blocked_by = uid
      where public.friendships.status <> 'blocked';
  delete from public.live_session_members m
    using public.live_sessions s
    where m.live_session_id = s.id
      and ((s.owner_id = uid and m.user_id = p_user) or (s.owner_id = p_user and m.user_id = uid));
end $$;

-- ================================================================== S6 — classements : date au jour
create or replace function public.get_leaderboard(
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
  select r.rnk, r.username, r.best_time_ms, r.kart_type,
         (date_trunc('day', r.driven_at at time zone 'Europe/Paris') at time zone 'Europe/Paris'),
         r.is_me, r.is_friend
  from ranked r
  where (r.rn > off and r.rn <= off + lim) or (r.is_me and not (r.rn > off and r.rn <= off + lim))
  order by (r.is_me and not (r.rn > off and r.rn <= off + lim)), r.rn;
end $$;

-- ================================================================== S8 — publish_track : liste blanche
-- Le circuit publié est reconstruit à partir de champs contrôlés (nom, pays, ville, portes, tracé,
-- longueur) : aucune clé libre du JSON du pilote n'atteint le catalogue public.
create function private.clean_point(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('lat', private.try_num(p ->> 'lat'), 'lon', private.try_num(p ->> 'lon'))
$$;
create function private.clean_gate(g jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('a', private.clean_point(g -> 'a'), 'b', private.clean_point(g -> 'b'))
$$;
create function private.clean_public_track(p_id uuid, p_data jsonb, p_name text, p_country text,
                                           p_city text, p_direction int, p_length real)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', p_id::text, 'name', p_name, 'country', p_country, 'city', p_city,
    'start', private.clean_gate(p_data -> 'start'),
    'direction', coalesce(p_direction, 0),
    'splits', coalesce((select jsonb_agg(private.clean_gate(g.value) order by g.ord)
                        from jsonb_array_elements(case when jsonb_typeof(p_data -> 'splits') = 'array'
                                                       then p_data -> 'splits' else '[]'::jsonb end)
                             with ordinality as g(value, ord)
                        where g.ord <= 20), '[]'::jsonb),
    'outline', case when jsonb_typeof(p_data -> 'outline') = 'array' then
                 (select jsonb_agg(private.clean_point(o.value) order by o.ord)
                  from jsonb_array_elements(p_data -> 'outline') with ordinality as o(value, ord)
                  where o.ord <= 5000) end,
    'lengthM', p_length, 'source', 'imported', 'publicTrackId', p_id::text,
    'createdAt', private.try_num(p_data ->> 'createdAt'), 'updatedAt', private.try_num(p_data ->> 'updatedAt'))
$$;
revoke all on function private.clean_point(jsonb), private.clean_gate(jsonb),
  private.clean_public_track(uuid, jsonb, text, text, text, int, real) from public, anon, authenticated;

create or replace function public.publish_track(p_track_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  t public.tracks%rowtype;
  dup uuid;
  new_id uuid := gen_random_uuid();
  doc jsonb;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select * into t from public.tracks
    where user_id = uid and id = p_track_id and deleted_at is null;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if t.start_line is null or t.anchor is null or char_length(coalesce(t.name, '')) < 2
     or t.length_m is null or t.length_m not between 150 and 5000 then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  perform private.hit_rate_limit('publish_track', 5, interval '1 day');

  select pt.id into dup from public.public_tracks pt
    where pt.status <> 'hidden' and extensions.st_dwithin(pt.start_line, t.start_line, 30)
    order by extensions.st_distance(pt.start_line, t.start_line)
    limit 1;
  if dup is not null then
    return jsonb_build_object('public_track_id', dup, 'status', 'duplicate');
  end if;

  doc := private.clean_public_track(new_id, t.data, t.name, t.country::text, t.city, t.direction, t.length_m);
  insert into public.public_tracks
      (id, name, country, city, start_line, split_lines, outline, anchor, direction, length_m,
       track, created_by, source_track_id)
    values (new_id, t.name, t.country, t.city, t.start_line, t.split_lines, t.outline, t.anchor,
            coalesce(t.direction, 0), t.length_m, doc, uid, t.id);
  return jsonb_build_object('public_track_id', new_id, 'status', 'created');
end $$;

-- ================================================================== S11 — export des amis
-- Mes lignes d'amitié SANS les blocages posés par l'autre (qu'une exportation ne doit pas révéler).
-- Réservée à service_role (Edge Function `export-data`) : `select * from public.export_friendships(uid)`.
create function public.export_friendships(p_user uuid)
returns setof public.friendships
language sql stable security invoker set search_path = '' as $$
  select f.* from public.friendships f
  where p_user in (f.user_low, f.user_high)
    and (f.status <> 'blocked' or f.blocked_by = p_user)
  order by f.user_low, f.user_high
$$;
revoke all on function public.export_friendships(uuid) from public, anon, authenticated;
grant execute on function public.export_friendships(uuid) to service_role;
