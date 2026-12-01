# Brief — db (Sonnet, effort high)

Mission : `MISSION.md`, phases 1 et 5 (partie SQL). Lis d'abord `.team/BACKEND_DOCS.md`, `.team/PROTOCOL.md`, puis **`docs/backend/DATA_MODEL.md` (validé par architect : c'est ta spécification)** et `docs/backend/ARCHITECTURE.md`.

Tu possèdes : `supabase/migrations/*` (hors fichiers `*_storage_*`, `*_realtime_*`, `*_cron_*` qui sont à `api`), `supabase/seed.sql`, `supabase/tests/database/**`, `supabase/tests/harness/**`, `packages/db-types/**`.

Règles propres :
- Les deux migrations `20261130…` sont publiées : **ne les modifie pas**, ajoute de nouvelles migrations. L'app publiée appelle `sync_upsert` / `delete_my_account` : rien ne doit casser pour elle (compatibilité en arrière, testée).
- PostGIS dans le schéma `extensions`. Toute fonction `security definer` a `set search_path = ''` et des noms qualifiés. RLS activée sur chaque table, `revoke` explicite pour `anon` là où rien n'est public. `(select auth.uid())` dans les politiques (performance).
- Pas de Docker ici : ta boucle locale est le **harnais PGlite** (PGlite 0.6.1 + `@electric-sql/pglite-postgis` + `@electric-sql/pglite-pgtap`, déjà installés à la racine). Les tests sont des fichiers **pgTAP** `supabase/tests/database/*.sql` qui doivent passer à l'identique dans le harnais et dans `supabase test db` (CI). Le stub doit imiter Supabase au plus près (rôles `anon`/`authenticated`/`service_role`, `auth.uid()`/`auth.jwt()`/`auth.role()`, `auth.users`, schéma `storage` minimal avec `storage.objects`/`storage.buckets`/`storage.foldername()`, schéma `realtime` minimal avec `realtime.messages`/`realtime.topic()`, schéma `extensions`, privilèges par défaut de Supabase) — documente chaque écart dans `supabase/tests/harness/README.md`.
- Types : `packages/db-types/src/database.ts` (paquet `@chrono/db-types`, workspace npm). `supabase gen types` exige normalement la pile locale : essaie `npx supabase gen types --lang typescript --db-url <url>` contre `@electric-sql/pglite-socket` (à demander au lead s'il n'est pas installé) ; si le CLI exige Docker, écris le fichier à la main en suivant exactement le format du générateur et laisse la CI le vérifier (diff), note-le dans DECISIONS.

Qualité avant DONE : `npm run test:db` + `npm run test:rls` + `npm run ci` verts. Commits `db: …` sur `team/db`.
