-- Extensions requises par la migration Cron (20261201171000) et les appels d'Edge Functions.
-- Elles étaient absentes : `supabase start` échouait sur `cron.schedule` / `net.http_post`.
--
--   pg_cron : doit être installée dans le schéma `pg_catalog` (sinon « must be installed in
--             schema "pg_catalog" ») ; elle crée elle-même le schéma `cron`.
--   pg_net  : schéma `extensions` (doc Supabase) ; elle crée le schéma `net` (`net.http_post`).
--   vault   : actif par défaut sur Supabase ; `if not exists` ne fait rien s'il l'est déjà.
-- Le harnais PGlite (supabase/tests/harness/lib.mjs) retire ces trois `create extension` et fournit
-- des stubs `cron`, `net`, `vault` : ils ne sont donc exercés que par `supabase start` / la CI.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

-- Le rôle `postgres` (propriétaire des fonctions `private.housekeeping`, `call_edge_function`) doit
-- pouvoir lire et nettoyer `cron.*` (recommandé par la doc pg_cron de Supabase).
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;
