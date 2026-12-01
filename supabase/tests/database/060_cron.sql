-- Cron : planification, purge des tombes, entretien, appel des Edge Functions (secrets dans Vault).
begin;

select plan(26);

insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000000a', 'a@test.local');

-- ------------------------------------------------------------------ planification
select is((select count(*)::int from cron.job where jobname in
  ('purge-tombstones', 'storage-gc', 'storage-orphans', 'housekeeping')), 4, 'quatre jobs planifiés');
select is((select schedule from cron.job where jobname = 'purge-tombstones'), '15 3 * * *', 'purge à 03:15 UTC');
select is((select schedule from cron.job where jobname = 'storage-gc'), '7 * * * *', 'storage-gc toutes les heures');
select is((select schedule from cron.job where jobname = 'storage-orphans'), '30 3 * * *', 'orphelins à 03:30 UTC');
select is((select schedule from cron.job where jobname = 'housekeeping'), '0 4 * * *', 'entretien à 04:00 UTC');
select is((select count(*)::int from cron.job where command ~* '(sb_secret|sb_publishable|eyJ[A-Za-z0-9_-]{10,}|service_role)'), 0,
  'aucun secret dans les commandes planifiées');

-- ------------------------------------------------------------------ purge des tombes
insert into public.sessions (user_id, id, started_at, summary, updated_at, deleted_at) values
  ('00000000-0000-4000-8000-00000000000a', '0192f1c0-0000-7000-8000-000000000001', 1, '{}', 1,
   private.now_ms() - 40::bigint * 86400000),
  ('00000000-0000-4000-8000-00000000000a', '0192f1c0-0000-7000-8000-000000000002', 1, '{}', 1,
   private.now_ms() - 10::bigint * 86400000),
  ('00000000-0000-4000-8000-00000000000a', '0192f1c0-0000-7000-8000-000000000003', 1, '{}', 1, null);
insert into public.karts (user_id, id, data, updated_at, deleted_at) values
  ('00000000-0000-4000-8000-00000000000a', 'old', '{}', 1, private.now_ms() - 31::bigint * 86400000),
  ('00000000-0000-4000-8000-00000000000a', 'live', '{"name":"k"}', 1, null);

select is((select (private.purge_tombstones(30) ->> 'sessions')::int), 1, 'une session ancienne purgée');
select is((select count(*)::int from public.sessions where id = '0192f1c0-0000-7000-8000-000000000001'), 0,
  'la tombe de 40 jours a disparu');
select is((select count(*)::int from public.sessions where id = '0192f1c0-0000-7000-8000-000000000002'), 1,
  'la tombe de 10 jours est conservée (les autres appareils doivent la recevoir)');
select is((select count(*)::int from public.sessions where id = '0192f1c0-0000-7000-8000-000000000003'), 1,
  'une session vivante n''est jamais purgée');
select is((select count(*)::int from public.karts where id = 'old'), 0, 'kart supprimé depuis 31 jours purgé');
select is((select count(*)::int from public.karts where id = 'live'), 1, 'kart vivant conservé');
select is((select (private.purge_tombstones(30) ->> 'sessions')::int), 0, 'idempotent');
select throws_ok($$select private.purge_tombstones(1)$$, '22023', null, 'délai de moins de 7 jours refusé');

-- ------------------------------------------------------------------ entretien
insert into private.rate_limits (user_id, action, window_start, hits) values
  ('00000000-0000-4000-8000-00000000000a', 'old', now() - interval '3 days', 5),
  ('00000000-0000-4000-8000-00000000000a', 'fresh', now(), 1);
select is((select (private.housekeeping() ->> 'rate_limits')::int), 1, 'compteurs de plus de 2 jours supprimés');
select is((select count(*)::int from private.rate_limits where action = 'fresh'), 1, 'compteur récent conservé');
select is((select count(*)::int from private.usage_snapshots where taken_at > now() - interval '1 minute'), 1,
  'un relevé d''usage est enregistré');
select ok((select users >= 1 and sessions >= 1 from private.usage_snapshots order by taken_at desc limit 1),
  'le relevé compte utilisateurs et sessions');

-- ------------------------------------------------------------------ appel d'Edge Function
-- Requêtes HTTP envoyées : table du stub PGlite (`net._http_calls`) ou file réelle de pg_net
-- (`net.http_request_queue`), lues à travers une vue temporaire commune.
do $$
begin
  if to_regclass('net._http_calls') is not null then
    execute 'create temp view http_calls as select id, url, headers from net._http_calls';
  else
    execute 'create temp view http_calls as select id, url, headers from net.http_request_queue';
  end if;
end $$;
create temp table http_baseline as select count(*)::int as n from http_calls;

select is((select private.call_edge_function('storage-gc')), null::bigint,
  'sans secrets Vault : appel ignoré, pas d''erreur');
select is((select count(*)::int from http_calls) - (select n from http_baseline), 0,
  'aucune requête HTTP sans secrets');

select vault.create_secret('https://abcdefgh.supabase.co/', 'project_url');
select vault.create_secret('sb_secret_test_value', 'cron_secret_key');
select ok((select private.call_edge_function('storage-gc', '{"mode":"queue"}'::jsonb)) is not null,
  'avec secrets : requête envoyée');
select is((select url from http_calls order by id desc limit 1),
  'https://abcdefgh.supabase.co/functions/v1/storage-gc', 'URL construite sans double barre');
select is((select headers ->> 'apikey' from http_calls order by id desc limit 1), 'sb_secret_test_value',
  'clé secrète transmise dans l''en-tête apikey');
select throws_ok($$select private.call_edge_function('../x')$$, '22023', null, 'nom de fonction invalide refusé');

-- ------------------------------------------------------------------ droits
set local role authenticated;
select throws_ok($$select private.call_edge_function('storage-gc')$$, '42501', null,
  'authenticated ne peut pas appeler call_edge_function');
reset role;
set local role service_role;
select throws_ok($$select private.purge_tombstones(30)$$, '42501', null,
  'service_role ne peut pas appeler purge_tombstones');
reset role;

select * from finish();
rollback;
