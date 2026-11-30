-- Chrono Karting — sync v1.1 (auth agent).
-- A tombstone must not keep the deleted content in the cloud (privacy: a deleted session must not
-- leave its GPS trace on the server). v1 kept `fixes_gz` / `imu_gz` / laps / setup on delete.
-- This version of sync_upsert wipes the payload of a row as soon as `row_deleted_at` is set;
-- only (id, updated_at, deleted_at) remain so other devices learn about the deletion.
-- Same signature, same last-writer-wins rule (client `updated_at`, strictly newer wins).

create or replace function public.sync_upsert(
  entity text, row_id text, payload jsonb, row_updated_at bigint, row_deleted_at bigint default null
)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  n int := 0;
  dead boolean := row_deleted_at is not null;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if char_length(row_id) > 64 then
    raise exception 'row id too long' using errcode = '22023';
  end if;
  if entity = 'track' then
    insert into public.tracks as t (user_id, id, data, updated_at, deleted_at)
      values (uid, row_id, case when dead then '{}'::jsonb else payload end, row_updated_at, row_deleted_at)
      on conflict (user_id, id) do update
        set data = excluded.data, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
        where t.updated_at < excluded.updated_at;
    get diagnostics n = row_count;
  elsif entity = 'kart' then
    insert into public.karts as k (user_id, id, data, updated_at, deleted_at)
      values (uid, row_id, case when dead then '{}'::jsonb else payload end, row_updated_at, row_deleted_at)
      on conflict (user_id, id) do update
        set data = excluded.data, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
        where k.updated_at < excluded.updated_at;
    get diagnostics n = row_count;
  elsif entity = 'session' then
    insert into public.sessions as s
        (user_id, id, track_id, started_at, summary, fixes_gz, imu_gz, updated_at, deleted_at)
      values (uid, row_id,
              case when dead then null else payload->>'trackId' end,
              coalesce((payload->>'startedAt')::bigint, 0),
              case when dead then '{}'::jsonb else coalesce(payload->'summary', '{}'::jsonb) end,
              case when dead then null else payload->>'fixesGz' end,
              case when dead then null else payload->>'imuGz' end,
              row_updated_at, row_deleted_at)
      on conflict (user_id, id) do update
        set track_id = excluded.track_id,
            started_at = case when excluded.deleted_at is not null then s.started_at
                              else excluded.started_at end,
            summary = excluded.summary,
            -- raw fixes are sent once: keep the stored ones when an edit carries none,
            -- drop them with the tombstone
            fixes_gz = case when excluded.deleted_at is not null then null
                            else coalesce(excluded.fixes_gz, s.fixes_gz) end,
            imu_gz = case when excluded.deleted_at is not null then null
                          else coalesce(excluded.imu_gz, s.imu_gz) end,
            updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
        where s.updated_at < excluded.updated_at;
    get diagnostics n = row_count;
    if n > 0 and dead then
      delete from public.laps where user_id = uid and session_id = row_id;
      delete from public.setups where user_id = uid and session_id = row_id;
    end if;
    if n > 0 and not dead and payload ? 'laps' then
      delete from public.laps where user_id = uid and session_id = row_id;
      insert into public.laps (user_id, session_id, n, data)
        select uid, row_id, (l->>'n')::int, l from jsonb_array_elements(payload->'laps') l;
    end if;
    if n > 0 and not dead and payload ? 'setup' then
      insert into public.setups as st (user_id, session_id, data, updated_at)
        values (uid, row_id, payload->'setup', row_updated_at)
        on conflict (user_id, session_id) do update
          set data = excluded.data, updated_at = excluded.updated_at
          where st.updated_at < excluded.updated_at;
    end if;
  elsif entity = 'profile' then
    insert into public.profiles as p (id, first_name, level, kart_type, category, units, updated_at)
      values (uid, left(coalesce(payload->>'firstName', ''), 60), payload->>'level',
              payload->>'kartType', left(coalesce(payload->>'category', ''), 60),
              coalesce(payload->>'units', 'kmh'), row_updated_at)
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

revoke all on function public.sync_upsert(text, text, jsonb, bigint, bigint) from public, anon;
grant execute on function public.sync_upsert(text, text, jsonb, bigint, bigint) to authenticated;
