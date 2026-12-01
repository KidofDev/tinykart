-- Cron : jobs classement et stand.
begin;

select plan(5);

select is((select schedule from cron.job where jobname = 'leaderboard-rebuild'), '45 3 * * *',
  'classement reconstruit à 03:45 UTC');
select is((select schedule from cron.job where jobname = 'live-sessions-expire'), '*/15 * * * *',
  'expiration toutes les 15 minutes');
select lives_ok($$select private.rebuild_leaderboard()$$, 'la commande du job de classement s''exécute');
select is((select (private.expire_live_sessions() ->> 'ended')::int), 0,
  'la commande du job d''expiration s''exécute');
select is((select count(*)::int from cron.job where jobname in ('purge-tombstones', 'storage-gc',
  'storage-orphans', 'housekeeping', 'leaderboard-rebuild', 'live-sessions-expire')), 6,
  'six jobs au total');

select * from finish();
rollback;
