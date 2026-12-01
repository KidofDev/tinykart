# Tâches — db

- [ ] **B1 — Harnais PGlite** : `supabase/tests/harness/` (stub Supabase + chargement des migrations dans l'ordre + `seed.sql` + exécution de chaque `supabase/tests/database/*.sql` pgTAP, sortie TAP lisible, code de sortie ≠ 0 en cas d'échec), script racine `test:db` = `node supabase/tests/harness/run.mjs` (déjà dans `package.json` : crée ce point d entrée). Un premier test pgTAP qui couvre la v1 existante (RLS des 6 tables).
- [ ] **B2 — Migrations du modèle** selon `docs/backend/DATA_MODEL.md` : PostGIS, colonnes communes (uuid client, `created_at`, `updated_at` par trigger, `deleted_at`, `user_id`), profiles (pseudo unique, public non par défaut, trigger à l'inscription), devices, karts (location), tracks (géométries), sessions, laps (ms entiers), setups, index, RLS, `nearest_tracks`, fonctions de synchro push/pull. Compatibilité avec l'app publiée.
- [ ] **B3 — `supabase/seed.sql`** : circuits d'exemple (dont des circuits réels publics avec des coordonnées approximatives), un utilisateur de test (`test@chrono.local`, mot de passe documenté, local uniquement), sessions simulées avec tours.
- [ ] **B4 — Tests pgTAP** : pour chaque table, A ne lit / n'insère comme B / ne modifie / ne supprime pas les lignes de B ; `anon` n'a rien de privé ; profils/circuits publics lisibles par les connectés ; `nearest_tracks` ; synchro idempotente et dernier modifié gagne ; suppression de compte complète.
- [ ] **B5 — `packages/db-types`** : types générés + export utilisable par l'app et les Edge Functions ; indique à ops le chemin exact.
- [ ] **B6 — Phase 5 (SQL)** — après validation du cœur : classements par circuit (tours vérifiés, filtres tous/amis/mois/type de kart, profils publics, pseudo seul), classement des karts de location (agrégat anonyme), mode stand (sessions en direct, codes d'invitation, droits), amis (demande/accepte/bloque), avec tests pgTAP.

**Ordre (DATA_MODEL §7, validé par architect)** : B1 harnais (stubs aussi pour `pg_cron`/`pg_net`/`vault` si une migration les touche) → B2 = migrations 1 à 4 (`v2_foundation`, `v2_sync_tables`, `v2_tracks_catalog`, `v2_sync_api`) → **compte-rendu dès la migration 4 fusionnable** (api et client en dépendent) → B3 seed → B4 tests §8 → B5 db-types → B6 = migrations 6 à 8 (`v2_social`, `v2_leaderboards`, `v2_stand`).

**Ajout (demande d'api, lead)** : `public.record_verifications(p_user uuid, p_session text, p_rows jsonb)` enveloppe de `private.record_verifications`, réservée à `service_role` (revoke public/anon/authenticated), clés de `p_rows` : lap_n, public_track_id, geometry_version, status, reason, time_ms, client_time_ms, sector_ms, kart_type, rental_number, driven_at, trace_sha256, algo_version — à livrer avec B6 (migration leaderboards) + test pgTAP des droits.

- [ ] **B6 bis — `public.record_verifications`** (demande lead) : enveloppe publique pour `api` (appelée par `verify-lap` avec la clé secrète), à livrer avec B6 ; `execute` réservé à `service_role`.

---
## Compte-rendu — B1, B2, B4 (partiel), B5 : prêt à fusionner (`team/db`, 3 commits `db: …`)
STATUS: DONE
TASK: B1 B2 B5, B4 (cœur : tests §8 hors social/classements/stand)
CHANGED: supabase/tests/harness/{stub.sql,lib.mjs,run.mjs,README.md}, supabase/migrations/20261201141600_v2_foundation.sql, …141700_v2_sync_tables.sql, …141800_v2_tracks_catalog.sql, …141900_v2_sync_api.sql, supabase/tests/database/{001_v1_rls,010_derived_columns,020_sync_api,030_tracks_catalog}.sql, supabase/tests/rls.test.mjs (boot via le harnais, 3 nouvelles tables publiques acceptées), packages/db-types/** (nouveau workspace)
TESTS: ok — test:db 4 fichiers / 223 tests ; test:rls 41 ; typecheck db-types + lint ok. `npm run ci` : format:check échoue sur `.team/scripts/watch-team.mjs` (pas à moi) ; un test jest `cockpitComponents` a échoué une fois (timeout sous charge) puis passe seul (30/30).
NOTE: voir les lignes [db] de DECISIONS.md. Pour ops : `[storage]`, `[realtime]` et `[db.seed]` à activer dans config.toml. Pour lead : `npm install` lie `@chrono/db-types` (non fait). api/client : RPC `sync_push/sync_pull/attach_trace/nearest_tracks/publish_track`, codes d'erreur = message P0001 (voir types dans `packages/db-types/src/database.ts` ; `gen:check` compare). Restent B3 (seed), puis B6.

---
## Compte-rendu — B3 + B6 (SQL) : prêt à fusionner (`team/db`, backend déjà fusionné dedans)
STATUS: DONE
TASK: B3, B6, B6 bis (record_verifications)
CHANGED: supabase/seed.sql, supabase/migrations/20261201154000_v2_social.sql, …172000_v2_leaderboards.sql, …173000_v2_stand.sql, supabase/tests/database/{070_social,080_leaderboards,090_stand}.sql, supabase/tests/rls.test.mjs (liste des tables), packages/db-types/src/database.ts (régénéré : 13 tables, 29 fonctions)
TESTS: ok — test:db 9 fichiers / 471 tests (inclut ceux d'api 050/060) ; test:rls 41 ; db-types typecheck + gen:check.
NOTE: voir les lignes [db] de DECISIONS.md (join_live_session renvoie 0 ligne si code invalide). Pour api : cron `leaderboard-rebuild` → `private.rebuild_leaderboard()` ; `live-sessions-expire` → `private.expire_live_sessions()` ; politiques Realtime → `private.can_access_stand((select realtime.topic()))`. Reste : B4 complet (tests de §8 couverts : RLS, synchro, dérivées, privilèges, nearest, classements, stand, suppression de compte) — rien d'autre à ma charge.

## B7 — test de bout en bout (lead, 2026-12-01)
- [ ] `supabase/tests/e2e/flow.test.mjs` (node --test + `@supabase/supabase-js`, contre la **vraie pile locale** `supabase start` + `supabase functions serve` en CI ; ignoré proprement si `SUPABASE_URL` absent) : inscription (e-mail de test, confirmation désactivée en local ou via l'API admin) → `sync_push` d'une session faite « hors ligne » (ids uuidv7, tours, kart de location) → upload de la trace CKT1 (`@chrono/trace-format`) + `attach_trace` → 2e client connecté au même compte : `sync_pull` retrouve tout → `verify-lap` → classement → `delete-account` → vérification qu'il ne reste **aucune** ligne ni aucun objet Storage de l'utilisateur (requêtes admin). Donne à ops la commande exacte pour `backend.yml` dans ton compte-rendu.
