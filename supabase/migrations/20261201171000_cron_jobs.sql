-- Cron (api) : purge des tombes, entretien, et appels planifiés des Edge Functions.
-- Voir docs/backend/DATA_MODEL.md §5. Les jobs qui dépendent des migrations « classements » et
-- « stand » (reconstruction du classement, expiration des sessions en direct) sont ajoutés par
-- une migration `*_cron_*` ultérieure, quand ces fonctions existent.
--
-- Secrets : AUCUN secret dans ce fichier. L'URL du projet et la clé secrète sont lues dans Vault
-- (noms `project_url` et `cron_secret_key`), créés une fois par `ops` — voir docs/BACKEND_SETUP.md :
--   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
--   select vault.create_secret('<clé secrète sb_secret_…>', 'cron_secret_key');

-- ------------------------------------------------------------------ tombes
-- Supprime pour de bon les lignes marquées supprimées depuis plus de `p_days` jours. Le délai
-- laisse aux autres appareils le temps de recevoir la tombe (`sync_pull` : `reset_required` au-delà).
-- Les fichiers de ces sessions ont déjà été mis en file au moment de la tombe.
create function private.purge_tombstones(p_days int default 30)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  cutoff bigint := private.now_ms() - p_days::bigint * 86400000;
  t text;
  n bigint;
  report jsonb := '{}'::jsonb;
begin
  if p_days < 7 then
    raise exception 'p_days must be >= 7' using errcode = '22023';
  end if;
  foreach t in array array['tracks', 'karts', 'sessions', 'devices', 'setup_presets'] loop
    if to_regclass(format('public.%I', t)) is null then
      continue; -- table pas encore créée
    end if;
    execute format('delete from public.%I where deleted_at is not null and deleted_at < $1', t)
      using cutoff;
    get diagnostics n = row_count;
    report := report || jsonb_build_object(t, n);
  end loop;
  return report;
end $$;

-- ------------------------------------------------------------------ entretien + relevé d'usage
create function private.housekeeping()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  n_rate bigint;
  n_runs bigint := 0;
  n_verif bigint := 0;
begin
  delete from private.rate_limits where window_start < now() - interval '2 days';
  get diagnostics n_rate = row_count;

  if to_regclass('cron.job_run_details') is not null then
    delete from cron.job_run_details where end_time < now() - interval '7 days';
    get diagnostics n_runs = row_count;
  end if;

  if to_regclass('public.lap_verifications') is not null then
    delete from public.lap_verifications
      where status = 'rejected' and verified_at < now() - interval '90 days';
    get diagnostics n_verif = row_count;
  end if;

  -- relevé pour les alertes de quota (lu par `ops`)
  insert into private.usage_snapshots (db_bytes, storage_bytes, objects, users, sessions)
  select pg_database_size(current_database()),
         coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o), 0),
         (select count(*) from storage.objects),
         (select count(*) from auth.users),
         (select count(*) from public.sessions where deleted_at is null)
  on conflict (taken_at) do nothing;
  delete from private.usage_snapshots where taken_at < now() - interval '90 days';

  return jsonb_build_object('rate_limits', n_rate, 'cron_runs', n_runs, 'rejected_verifications', n_verif);
end $$;

-- ------------------------------------------------------------------ appel d'une Edge Function
-- Appel HTTP asynchrone (pg_net) avec la clé secrète lue dans Vault. Sans secrets (base locale,
-- projet neuf) : ne fait rien et le dit, au lieu de faire échouer le job.
create function private.call_edge_function(p_name text, p_body jsonb default '{}'::jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  base_url text;
  secret_key text;
begin
  if p_name !~ '^[a-z][a-z0-9-]{0,62}$' then
    raise exception 'invalid function name' using errcode = '22023';
  end if;
  select decrypted_secret into base_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into secret_key from vault.decrypted_secrets where name = 'cron_secret_key';
  if base_url is null or secret_key is null then
    raise notice 'call_edge_function(%): secrets Vault project_url / cron_secret_key absents, appel ignoré', p_name;
    return null;
  end if;
  return net.http_post(
    url := rtrim(base_url, '/') || '/functions/v1/' || p_name,
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', secret_key),
    body := p_body,
    timeout_milliseconds := 30000
  );
end $$;

revoke all on function
  private.purge_tombstones(int), private.housekeeping(), private.call_edge_function(text, jsonb)
  from public, anon, authenticated, service_role;

-- ------------------------------------------------------------------ planification (UTC)
select cron.schedule('purge-tombstones', '15 3 * * *', $$select private.purge_tombstones(30)$$);
select cron.schedule('storage-gc', '7 * * * *',
  $$select private.call_edge_function('storage-gc', '{"mode":"queue"}'::jsonb)$$);
select cron.schedule('storage-orphans', '30 3 * * *',
  $$select private.call_edge_function('storage-gc', '{"mode":"orphans"}'::jsonb)$$);
select cron.schedule('housekeeping', '0 4 * * *', $$select private.housekeeping()$$);
