-- Cron (api) : `private.purge_tombstones` en `delete` statiques.
-- `supabase db lint` (plpgsql_check) évaluait mal le `execute format('… public.%I …')` de la boucle
-- (relation public."{tracks,karts,…}" does not exist). Même comportement, même rapport, même garde.
-- Les tables existent toutes depuis `20261201141700_v2_sync_tables.sql` : plus de test d'existence.
create or replace function private.purge_tombstones(p_days int default 30)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  cutoff bigint := private.now_ms() - p_days::bigint * 86400000;
  n_tracks bigint;
  n_karts bigint;
  n_sessions bigint;
  n_devices bigint;
  n_presets bigint;
begin
  if p_days < 7 then
    raise exception 'p_days must be >= 7' using errcode = '22023';
  end if;

  delete from public.tracks where deleted_at is not null and deleted_at < cutoff;
  get diagnostics n_tracks = row_count;
  delete from public.karts where deleted_at is not null and deleted_at < cutoff;
  get diagnostics n_karts = row_count;
  -- la suppression d'une session emporte ses tours, réglages et vérifications (cascade)
  delete from public.sessions where deleted_at is not null and deleted_at < cutoff;
  get diagnostics n_sessions = row_count;
  delete from public.devices where deleted_at is not null and deleted_at < cutoff;
  get diagnostics n_devices = row_count;
  delete from public.setup_presets where deleted_at is not null and deleted_at < cutoff;
  get diagnostics n_presets = row_count;

  return jsonb_build_object(
    'tracks', n_tracks, 'karts', n_karts, 'sessions', n_sessions,
    'devices', n_devices, 'setup_presets', n_presets);
end $$;
