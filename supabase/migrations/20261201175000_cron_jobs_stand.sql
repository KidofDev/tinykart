-- Cron (api), suite : jobs qui dépendent des migrations « classements » et « stand ».
select cron.schedule('leaderboard-rebuild', '45 3 * * *', $$select private.rebuild_leaderboard()$$);
select cron.schedule('live-sessions-expire', '*/15 * * * *', $$select private.expire_live_sessions()$$);
