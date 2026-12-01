-- Chrono Karting — backend v2, migration 4/4 du cœur : API de synchronisation
-- (docs/backend/DATA_MODEL.md §3.2, §3.8).
--
--   private.apply_change   cœur unique de l'écriture (v1 `sync_upsert` ET v2 `sync_push`)
--   public.sync_push       lots ≤ 100, une sous-transaction par élément, statut par élément
--   public.sync_pull       toutes les entités en un appel, curseur (server_updated_at, id)
--   public.attach_trace    rattache la trace du Storage à une session (security definer)
--   public.sync_upsert     v1, redéfinie comme enveloppe de apply_change (même signature)
--   public.delete_my_account  v1, redéfinie : met aussi les fichiers Storage en file

-- ------------------------------------------------------------------ apply_change
-- Écrit UNE entité sous les droits de l'appelant (RLS appliquée). Dernier modifié gagne :
-- `updated_at` (horloge du client, ms) strictement plus récent, sinon 'stale' (égalité comprise).
-- `p_legacy` = appel de l'app v1 : accepte `fixesGz` / `imuGz`, ne touche jamais aux champs v2.
-- Une session v2 ne touche JAMAIS à fixes_gz / imu_gz / trace_*.
create function private.apply_change(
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
        (user_id, id, track_id, started_at, summary, fixes_gz, imu_gz, updated_at, deleted_at,
         device_id, gps_rate_hz, gps_quality, gps_hacc_median_m)
      values (
        uid, p_id,
        case when dead then null else pl ->> 'trackId' end,
        case when private.try_num(pl ->> 'startedAt') between 0 and 9007199254740991
             then round(private.try_num(pl ->> 'startedAt'))::bigint else 0 end,
        case when dead then '{}'::jsonb else coalesce(pl -> 'summary', '{}'::jsonb) end,
        case when dead or not p_legacy then null else pl ->> 'fixesGz' end,
        case when dead or not p_legacy then null else pl ->> 'imuGz' end,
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
            -- v1 : les points bruts sont envoyés une fois ; une édition sans eux garde les anciens.
            -- v2 : la trace passe par le Storage, ces colonnes ne bougent jamais.
            fixes_gz = case when excluded.deleted_at is not null then null
                            when p_legacy then coalesce(excluded.fixes_gz, s.fixes_gz)
                            else s.fixes_gz end,
            imu_gz = case when excluded.deleted_at is not null then null
                          when p_legacy then coalesce(excluded.imu_gz, s.imu_gz)
                          else s.imu_gz end,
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

-- ------------------------------------------------------------------ sync_push (v2)
-- Entrée : tableau ≤ 100 éléments (≤ 1 Mo) de
--   { "entity", "id", "updated_at", "deleted_at", "payload" }
-- Sortie : [{ "entity", "id", "status": "applied"|"stale"|"rejected", "server_updated_at"?, "error"? }]
-- `stale` : le serveur a une version égale ou plus récente (le client acquitte, le pull apporte la
-- bonne). Rejouer un lot est sans effet. Un élément refusé n'annule pas les autres.
-- error : invalid | clock_skew | quota_exceeded | too_large | unknown_entity.
create function public.sync_push(p_changes jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  item jsonb;
  ent text;
  rid text;
  ts numeric;
  dl numeric;
  dl_ms bigint;
  pl jsonb;
  st text;
  su timestamptz;
  err text;
  results jsonb := '[]'::jsonb;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_changes) > 100 or octet_length(p_changes::text) > 1048576 then
    raise exception 'too_large' using errcode = 'P0001';
  end if;

  for item in select e.value from jsonb_array_elements(p_changes) as e(value) loop
    st := null; err := null; su := null; dl_ms := null;
    ent := item ->> 'entity';
    rid := item ->> 'id';
    begin
      if ent is null or ent not in ('profile', 'track', 'kart', 'session', 'device', 'setup_preset') then
        err := 'unknown_entity';
      elsif rid is null or char_length(rid) > 64
            or (ent <> 'profile' and not private.is_uuid_text(rid)) then
        err := 'invalid';
      else
        ts := private.try_num(item ->> 'updated_at');
        if ts is null or ts <> trunc(ts) or ts <= 0 then
          err := 'invalid';
        elsif ts > private.now_ms() + 86400000 then
          err := 'clock_skew';
        else
          if jsonb_typeof(item -> 'deleted_at') is distinct from 'null' and item ? 'deleted_at' then
            dl := private.try_num(item ->> 'deleted_at');
            if dl is null or dl <> trunc(dl) or dl <= 0 or dl > 9007199254740991 then
              err := 'invalid';
            else
              dl_ms := dl::bigint;
            end if;
          end if;
          pl := item -> 'payload';
          if err is null and dl_ms is null and jsonb_typeof(pl) is distinct from 'object' then
            err := 'invalid';
          end if;
          if err is null and octet_length(coalesce(pl::text, '')) > 524288 then
            err := 'too_large';
          end if;
          if err is null then
            st := private.apply_change(ent, rid, pl, ts::bigint, dl_ms, false);
            su := case ent
              when 'profile' then (select x.server_updated_at from public.profiles x where x.id = uid)
              when 'track' then (select x.server_updated_at from public.tracks x where x.user_id = uid and x.id = rid)
              when 'kart' then (select x.server_updated_at from public.karts x where x.user_id = uid and x.id = rid)
              when 'session' then (select x.server_updated_at from public.sessions x where x.user_id = uid and x.id = rid)
              when 'device' then (select x.server_updated_at from public.devices x where x.user_id = uid and x.id = rid)
              when 'setup_preset' then (select x.server_updated_at from public.setup_presets x where x.user_id = uid and x.id = rid)
            end;
          end if;
        end if;
      end if;
    exception when others then
      -- transactions concurrentes, ressources, annulation : on laisse remonter (le client réessaie le lot)
      if sqlstate ~ '^(40|53|57)' then
        raise;
      end if;
      st := null;
      su := null;
      err := case when sqlerrm in ('quota_exceeded', 'too_large') then sqlerrm else 'invalid' end;
    end;
    results := results || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'entity', ent, 'id', rid,
      'status', case when err is not null then 'rejected' else st end,
      'server_updated_at', su, 'error', err)));
  end loop;
  return results;
end $$;

revoke all on function public.sync_push(jsonb) from public, anon;
grant execute on function public.sync_push(jsonb) to authenticated;

-- ------------------------------------------------------------------ sync_pull (v2)
-- p_cursors : { "<entité>": { "at": <timestamptz opaque>, "id": <texte> } | null, … }
-- Ordre des entités : profile, device, track, kart, setup_preset, session ; au plus p_limit lignes au
-- total (≤ 1 000 ; ≤ 100 sessions par appel, leurs tours étant embarqués). Par entité :
-- (server_updated_at, id) > curseur, tri croissant, et `server_updated_at` d'au moins 10 s (fenêtre
-- de stabilité : une transaction lente ne fait pas sauter de ligne).
-- Sortie : { changes: [{ entity, id, updated_at, deleted_at, server_updated_at, data }], cursors,
--            has_more, reset_required }.
-- reset_required : un curseur date de plus de 30 jours (horizon de purge des tombes) → repartir de zéro.
create function public.sync_pull(p_cursors jsonb default '{}'::jsonb, p_limit int default 500)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  ents text[] := array['profile', 'device', 'track', 'kart', 'setup_preset', 'session'];
  e text;
  c jsonb;
  c_at timestamptz;
  c_id text;
  lim int;
  remaining int;
  take int;
  q text;
  fetched jsonb;
  total int;
  changes jsonb := '[]'::jsonb;
  cursors jsonb := '{}'::jsonb;
  more boolean := false;
  horizon timestamptz := now() - interval '10 seconds';
  last_row jsonb;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  p_cursors := coalesce(p_cursors, '{}'::jsonb);
  if jsonb_typeof(p_cursors) is distinct from 'object' then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  lim := least(greatest(coalesce(p_limit, 500), 1), 1000);
  remaining := lim;

  -- horizon de purge des tombes
  foreach e in array ents loop
    c := p_cursors -> e;
    if jsonb_typeof(c) = 'object' then
      begin
        c_at := (c ->> 'at')::timestamptz;
      exception when others then
        raise exception 'invalid' using errcode = 'P0001';
      end;
      if c_at < now() - interval '30 days' then
        return jsonb_build_object('changes', '[]'::jsonb, 'cursors', '{}'::jsonb,
                                  'has_more', false, 'reset_required', true);
      end if;
    end if;
  end loop;

  foreach e in array ents loop
    if remaining <= 0 then
      more := true;
      exit;
    end if;
    c := p_cursors -> e;
    if jsonb_typeof(c) = 'object' then
      c_at := (c ->> 'at')::timestamptz;
      c_id := coalesce(c ->> 'id', '');
    else
      c_at := '-infinity'::timestamptz;
      c_id := '';
    end if;
    take := case when e = 'session' then least(remaining, 100) else remaining end;

    q := case e
      when 'profile' then $q$
        select jsonb_build_object('entity', 'profile', 'id', 'me', 'updated_at', x.updated_at,
                 'deleted_at', null, 'server_updated_at', x.server_updated_at,
                 'data', jsonb_build_object('firstName', x.first_name, 'level', x.level,
                   'kartType', x.kart_type, 'category', x.category, 'units', x.units,
                   'language', x.language)) as j,
               x.server_updated_at as su, 'me'::text as id
        from public.profiles x
        where x.id = $1 and x.updated_at > 0
          and (x.server_updated_at, 'me'::text) > ($2, $3) and x.server_updated_at <= $4
        order by su, id limit $5 $q$
      when 'device' then $q$
        select jsonb_build_object('entity', 'device', 'id', x.id, 'updated_at', x.updated_at,
                 'deleted_at', x.deleted_at, 'server_updated_at', x.server_updated_at,
                 'data', jsonb_build_object('serial', x.serial, 'name', x.name, 'hwRev', x.hw_rev,
                   'fwVersion', x.fw_version, 'protocolVersion', x.protocol_version,
                   'features', x.features, 'lastSeenAt', x.last_seen_at)) as j,
               x.server_updated_at as su, x.id
        from public.devices x
        where x.user_id = $1 and (x.server_updated_at, x.id) > ($2, $3) and x.server_updated_at <= $4
        order by su, id limit $5 $q$
      when 'track' then $q$
        select jsonb_build_object('entity', 'track', 'id', x.id, 'updated_at', x.updated_at,
                 'deleted_at', x.deleted_at, 'server_updated_at', x.server_updated_at,
                 'data', x.data) as j,
               x.server_updated_at as su, x.id
        from public.tracks x
        where x.user_id = $1 and (x.server_updated_at, x.id) > ($2, $3) and x.server_updated_at <= $4
        order by su, id limit $5 $q$
      when 'kart' then $q$
        select jsonb_build_object('entity', 'kart', 'id', x.id, 'updated_at', x.updated_at,
                 'deleted_at', x.deleted_at, 'server_updated_at', x.server_updated_at,
                 'data', x.data) as j,
               x.server_updated_at as su, x.id
        from public.karts x
        where x.user_id = $1 and (x.server_updated_at, x.id) > ($2, $3) and x.server_updated_at <= $4
        order by su, id limit $5 $q$
      when 'setup_preset' then $q$
        select jsonb_build_object('entity', 'setup_preset', 'id', x.id, 'updated_at', x.updated_at,
                 'deleted_at', x.deleted_at, 'server_updated_at', x.server_updated_at,
                 'data', jsonb_build_object('name', x.name, 'kartId', x.kart_id, 'values', x."values")) as j,
               x.server_updated_at as su, x.id
        from public.setup_presets x
        where x.user_id = $1 and (x.server_updated_at, x.id) > ($2, $3) and x.server_updated_at <= $4
        order by su, id limit $5 $q$
      when 'session' then $q$
        select jsonb_build_object('entity', 'session', 'id', x.id, 'updated_at', x.updated_at,
                 'deleted_at', x.deleted_at, 'server_updated_at', x.server_updated_at,
                 'data', jsonb_build_object(
                   'trackId', x.track_id, 'startedAt', x.started_at, 'summary', x.summary,
                   'laps', coalesce((select jsonb_agg(l.data order by l.n) from public.laps l
                                     where l.user_id = x.user_id and l.session_id = x.id), '[]'::jsonb),
                   'deviceId', x.device_id,
                   'gps', case when x.gps_rate_hz is null and x.gps_quality is null
                                    and x.gps_hacc_median_m is null then null
                               else jsonb_build_object('rateHz', x.gps_rate_hz, 'quality', x.gps_quality,
                                                       'hAccMedianM', x.gps_hacc_median_m) end,
                   'trace', case when x.trace_path is null then null
                                 else jsonb_build_object('path', x.trace_path, 'sha256', x.trace_sha256,
                                        'bytes', x.trace_bytes, 'fixCount', x.trace_fix_count,
                                        'imuCount', x.trace_imu_count, 'format', x.trace_format) end)) as j,
               x.server_updated_at as su, x.id
        from public.sessions x
        where x.user_id = $1 and (x.server_updated_at, x.id) > ($2, $3) and x.server_updated_at <= $4
        order by su, id limit $5 $q$
    end;

    execute 'select coalesce(jsonb_agg(f.j order by f.su, f.id), ''[]''::jsonb) from (' || q || ') f'
      into fetched using uid, c_at, c_id, horizon, take + 1;
    total := jsonb_array_length(fetched);
    if total > take then
      more := true;
      fetched := fetched - take;
      total := take;
    end if;
    if total > 0 then
      changes := changes || fetched;
      remaining := remaining - total;
      last_row := fetched -> (total - 1);
      cursors := cursors || jsonb_build_object(e, jsonb_build_object(
        'at', last_row -> 'server_updated_at', 'id', last_row ->> 'id'));
    elsif jsonb_typeof(p_cursors -> e) = 'object' then
      cursors := cursors || jsonb_build_object(e, p_cursors -> e);
    end if;
  end loop;

  return jsonb_build_object('changes', changes, 'cursors', cursors, 'has_more', more,
                            'reset_required', false);
end $$;

revoke all on function public.sync_pull(jsonb, int) from public, anon;
grant execute on function public.sync_pull(jsonb, int) to authenticated;

-- ------------------------------------------------------------------ attach_trace
-- Rattache le fichier `traces/<uid>/<session>.ckt` déjà envoyé au Storage (RLS Storage : dossier
-- propre) à la session. Écrit trace_* (colonnes fermées au client, d'où security definer).
-- `updated_at` (version LWW du client) reste inchangé : ce n'est pas une édition ; le trigger fait
-- avancer `server_updated_at`, donc les autres appareils voient la trace au prochain pull.
-- Erreurs : invalid, not_found, trace_missing, size_mismatch.
create function public.attach_trace(
  p_session_id text, p_sha256 text, p_bytes int, p_fix_count int,
  p_imu_count int default 0, p_format text default 'ckt1'
)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  path text;
  size_bytes bigint;
  found_object boolean;
  su timestamptz;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_format is distinct from 'ckt1'
     or coalesce(p_sha256 !~ '^[0-9a-f]{64}$', true)
     or p_bytes is null or p_bytes not between 1 and 5242880
     or p_fix_count is null or p_fix_count < 0
     or p_imu_count is null or p_imu_count < 0 then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.sessions s
                 where s.user_id = uid and s.id = p_session_id and s.deleted_at is null) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  path := uid::text || '/' || p_session_id || '.ckt';
  select true, (o.metadata ->> 'size')::bigint into found_object, size_bytes
    from storage.objects o where o.bucket_id = 'traces' and o.name = path;
  if not coalesce(found_object, false) then
    raise exception 'trace_missing' using errcode = 'P0001';
  end if;
  if size_bytes is distinct from p_bytes then
    raise exception 'size_mismatch' using errcode = 'P0001';
  end if;
  update public.sessions s
    set trace_path = path, trace_format = p_format, trace_bytes = p_bytes, trace_sha256 = p_sha256,
        trace_fix_count = p_fix_count, trace_imu_count = p_imu_count, trace_uploaded_at = now()
    where s.user_id = uid and s.id = p_session_id
    returning s.server_updated_at into su;
  return su;
end $$;

revoke all on function public.attach_trace(text, text, int, int, int, text) from public, anon;
grant execute on function public.attach_trace(text, text, int, int, int, text) to authenticated;

-- ------------------------------------------------------------------ sync_upsert (v1, redéfinie)
-- Même signature, même résultat booléen (« la ligne a été appliquée ») : enveloppe de apply_change.
create or replace function public.sync_upsert(
  entity text, row_id text, payload jsonb, row_updated_at bigint, row_deleted_at bigint default null
)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  return private.apply_change(entity, row_id, payload, row_updated_at, row_deleted_at, true) = 'applied';
end $$;

revoke all on function public.sync_upsert(text, text, jsonb, bigint, bigint) from public, anon;
grant execute on function public.sync_upsert(text, text, jsonb, bigint, bigint) to authenticated;

-- ------------------------------------------------------------------ delete_my_account (v1, redéfinie)
-- Met en file la suppression des fichiers de l'appelant (traces et avatars), puis supprime
-- l'utilisateur : toutes les tables cascadent (`public_tracks.created_by` passe à NULL). Les fichiers
-- ne sont jamais supprimés en SQL : l'Edge Function `storage-gc` les supprime par l'API Storage.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  insert into private.storage_deletions (bucket, path, reason)
    select o.bucket_id, o.name, 'account_deleted'
    from storage.objects o
    where o.bucket_id in ('traces', 'avatars') and (storage.foldername(o.name))[1] = uid::text
    on conflict (bucket, path) do nothing;
  delete from auth.users where id = uid;
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
