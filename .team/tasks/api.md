# Tâches — api

- [ ] **A1 — Socle** : `_shared/` (réponses d'erreur, CORS, validation zod, limitation de débit, client admin/utilisateur), `deno.json`, `.env.example`, premiers tests Deno.
- [ ] **A2 — Storage** : migration buckets `traces` (privé, `<user_id>/<session_id>.<ext>`, taille max, types MIME) et `avatars` (lecture publique, écriture propriétaire, taille max ; redimensionnement côté app car pas de transformation d'images sur Free) + politiques sur `storage.objects` + tests pgTAP.
- [ ] **A3 — `delete-account`** : suppression définitive et vérifiable (lignes, objets Storage des deux buckets, utilisateur Auth), réponse avec un récapitulatif ; idempotente.
- [ ] **A4 — `export-data`** : export complet (JSON de toutes les tables de l'utilisateur + liens signés courts vers ses traces, ou archive), limité en débit.
- [ ] **A5 — `verify-lap`** : recalcule les tours d'une session depuis sa trace avec `packages/timing-core`, compare aux tours envoyés (tolérance documentée), marque `verified` ; jamais de confiance au client.
- [ ] **A6 — Page web de suppression de compte** : `docs/delete-account/` (existe déjà : mets-la à jour pour le vrai flux, FR/EN, sans secret, hébergeable sur GitHub Pages).
- [ ] **A7 — Cron** : purge des tombstones > 30 jours, fichiers orphelins de `traces`, recalcul des classements (quand `db` aura livré B6).
- [ ] **A8 — Realtime mode stand** (après B6) : politiques sur `realtime.messages` (seuls le pilote et les invités d'une session en direct), format des messages légers (tours, « BOX », « +2 tours », « pousse »), tests.

**Ordre (DATA_MODEL §4, §5, §7)** : **A0 — `packages/trace-format`** (codage/décodage `CKT1`, workspace `@chrono/trace-format`, tests ; utilisé par l'app, `verify-lap`, `export-data`) puis A1 socle, puis A3/A4/A5 en code avec tests Deno (client Supabase injecté, pas besoin de la base). **A2 (migration 5 `storage_buckets`) seulement après la migration 4 de `db`** (le lead te prévient). Ajoute la fonction **`storage-gc`** (traite `storage_deletions`, mode `orphans`) à A7. Les sections `[functions.*]` de `supabase/config.toml` sont à toi. Vérifie tôt (A1) que `supabase functions deploy` embarque un import hors de `supabase/functions` (timing-core, trace-format) ; sinon copie générée dans `_shared/` contrôlée par la CI.

## Compte-rendu api — 2026-12-01 (branche team/api, dernier commit d489946)

STATUS: DONE (partiel : A8 et jobs cron « classement / stand » attendent `db` B6-B8)
TASK: A0, A1, A2, A3, A4, A5, A6, A7 (partiel) + storage-gc
CHANGED: packages/trace-format/**, supabase/functions/** (_shared, delete-account, export-data, verify-lap, storage-gc), supabase/migrations/20261201170000_storage_buckets.sql, 20261201171000_cron_jobs.sql, supabase/tests/database/050_storage.sql, 060_cron.sql, supabase/config.toml ([functions.*] ×4), docs/delete-account/** (index.html, delete.js, config.js, test), .prettierignore (+ _shared/vendor/)
TESTS: ok — trace-format jest 15 ; deno test 58 (socle 9, delete-account 11, export-data 10, verify-lap 21, storage-gc 7) ; pgTAP via test:db 48 (storage) + 26 (cron) ; page web node --test 8. Perf verify-lap : 90 000 points recalculés en ~100 ms.
NOTE: `npm run ci` complet non relancé après la dernière migration (voir ci-dessous).

### Points à traiter (lead / db / ops)
1. **db — enveloppe manquante** : `private.record_verifications` n'est pas appelable par supabase-js (schéma `private` non exposé). verify-lap appelle `rpc('record_verifications', {p_user, p_session, p_rows})` : db doit fournir `public.record_verifications(p_user uuid, p_session text, p_rows jsonb)` réservée à `service_role` (revoke public/anon/authenticated). Clés de p_rows : lap_n, public_track_id, geometry_version, status, reason, time_ms, client_time_ms, sector_ms, kart_type, rental_number, driven_at, trace_sha256, algo_version.
2. **Fusion** : j'ai fusionné le commit db 1e206a8 (harnais) dans team/api. Mes tests pgTAP ont été exécutés avec les migrations db 1-4 copiées en local (non commitées chez moi) ; ordre : mes migrations 170000/171000 sont postérieures à 141900. Colonnes supposées : sessions.trace_path, profiles.avatar_path, devices/setup_presets.deleted_at, private.rate_limits/storage_deletions/usage_snapshots.
3. **CI** : ajouter `deno test -A` dans supabase/functions, `node supabase/functions/_shared/sync-vendor.mjs --check` (copie générée de timing-core/trace-format ; Deno refuse les imports sans extension) et `node --test docs/delete-account/delete.test.mjs`.
4. **ops** : secrets Vault `project_url` et `cron_secret_key` (clé secrète) à créer une fois par projet ; `ALLOWED_ORIGINS` (Edge secrets) = origine GitHub Pages ; renseigner docs/delete-account/config.js (URL + clé publishable) et ajouter l'URL de redirection de la page dans Auth → URL Configuration ; déploiement avec `functions deploy --use-api` (sans Docker, imports hors dossier OK).
5. Décisions : verify_jwt=false partout, jeton vérifié dans le code (preflight CORS + erreurs JSON) ; rate limiting via `public.api_hit_rate_limit` (service_role seul, compteur conservé en cas d'abus) ; trace invalide/absente ⇒ tours rejetés `no_trace` ; circuit non public ⇒ aucune ligne écrite (public_track_id NOT NULL).
6. Reste : A8 (politiques realtime.messages) et jobs cron `leaderboard-rebuild` / `live-sessions-expire` après db B7/B8.

### A8 préparatoire — 2026-12-01 (team/api)
STATUS: DONE (spec + module) ; politiques realtime.messages à écrire après db B8
CHANGED: docs/backend/STAND.md, packages/stand-protocol/** (@chrono/stand-protocol)
TESTS: jest 16 ok (couverture au seuil), tsc et eslint propres. backend fusionné dans team/api : test:db 297 ok, deno 58 ok.
NOTE: client importe `@chrono/stand-protocol` (topicFor, encode/decode, Outbox côté stand, Dedup côté pilote, backoffMs, isStale). Node_modules : le lien du nouveau workspace n'existe pas encore → `npm install` côté lead.

## Suite (lead, 2026-12-01) — B6 fusionné dans backend
- [ ] **A8** : migration `*_realtime_stand.sql` (politiques `realtime.messages` via `private.can_access_stand((select realtime.topic()))`) + tests pgTAP ; jobs cron `leaderboard-rebuild` (`private.rebuild_leaderboard()`) et `live-sessions-expire` (`private.expire_live_sessions()`) ; `verify-lap` branché sur `public.record_verifications`. Puis mets à jour `docs/backend/STAND.md` si besoin.

### A8 — 2026-12-01 (team/api, après fusion de backend avec B6)
STATUS: DONE
TASK: A8 + jobs cron classement/stand + verify-lap branché sur public.record_verifications
CHANGED: supabase/migrations/20261201174000_realtime_stand.sql, 20261201175000_cron_jobs_stand.sql, supabase/tests/database/100_realtime_stand.sql (17), 065_cron_stand.sql (5), supabase/functions/verify-lap/handler.ts (+test), docs/backend/STAND.md
TESTS: test:db 493 ok (11 fichiers) ; deno 59 ok ; lint/check deno propres
NOTE: verify-lap mappe trace_changed → 409 et not_found → 404 (erreurs P0001 de private.record_verifications). Clés de p_rows compatibles (kart_type/rental_number/driven_at sont recalculés côté base, mes valeurs sont ignorées). Ops : désactiver « Allow public access » dans les réglages Realtime. `npm run ci` complet non lancé ici.

## A9 — corrections de l'audit de sécurité (lead, 2026-12-01) — détails dans `docs/backend/SECURITY.md`
- [ ] **S16 IMPORTANT (bug)** : `_shared/account-data.ts:25` trie `setups` par une colonne `id` inexistante → `export-data` échoue pour tous. Corrige + test qui l'aurait attrapé (requête validée contre le schéma de `@chrono/db-types`).
- [ ] **S4** : remplacer une trace vérifie le quota de 100 Mo (taille nette). **S5** : un seul avatar par utilisateur (chemin fixe ou nettoyage), taille et type MIME bornés.
- [ ] MINEURS : S12 (seuls le pilote/les rôles prévus émettent les messages de commande du stand), S15 (regex de chemins Storage stricte), S7 si db te le demande.

### A9 — 2026-12-01 (team/api)
STATUS: DONE
TASK: A9 (S16, S4, S5, S15, S11, S12)
CHANGED: supabase/functions/_shared/{account-data.ts,schema.test.ts,testing.ts}, export-data/*, verify-lap/handler.ts (SELECTS exporté), storage-gc/*, supabase/migrations/20261201180000_storage_hardening.sql, supabase/tests/database/051_storage_hardening.sql (10), supabase/tests/e2e/flow.test.mjs (+ étape export-data), packages/stand-protocol (acceptsEvent + correction de la recherche dans le prototype), docs/backend/STAND.md
TESTS: npm run ci complet vert (test:db 503, jest, static, gen:check) ; deno 66 ok ; e2e non exécutable ici (Docker).
- S16 : `setups` triée par `session_id`. Nouveau `_shared/schema.test.ts` : lit `@chrono/db-types` et vérifie tables, colonnes propriétaire, tri, SESSION_COLUMNS, SELECTS de verify-lap et RPC ; muté avec l'ancienne valeur il échoue (« setups.id n'existe pas »). Étape export-data ajoutée au e2e (à lancer en CI).
- S4 : `private.trace_quota_ok(name)` (taille nette hors fichier remplacé) sur insert ET update. S5 : `private.avatar_slots_ok()` ≤ 3 avatars (pas 1 : l'ancien avatar reste jusqu'au passage de storage-gc, sinon on ne pourrait pas en changer). Taille/MIME : déjà bornés par le bucket (512 Ko, webp/jpeg/png).
- S15 : regex d'UUID strictes (politiques, `gc_enqueue_orphans`, `PATH_RE`) et nom ne commençant pas par « . ».
- S11 : l'export n'inclut plus les blocages posés par l'autre personne (omissions restantes : user_metadata Auth, public_tracks.created_by, rate_limits — non exportés, à documenter côté privacy).
- S12 : politique Realtime inchangée (le champ `event` n'est pas garanti disponible à l'autorisation, non vérifiable sans Docker) → `acceptsEvent(receiver, event)` côté app, documenté. Bug trouvé au passage : `SENDERS`/`VALIDATORS` consultés avec `constructor` passaient (prototype) → `Object.hasOwn`.
- S7 : non demandé par db, non traité.

## A10 — export complet (lead, 2026-12-01)
- [ ] `export-data` inclut l'identité du compte : e-mail, date de création, fournisseurs liés (identities sans jetons), `user_metadata` (nom/photo Google-Apple, locale) — via l'API admin ; test Deno. `docs/backend/STAND.md` : préciser que le pseudo du pilote peut transiter dans le canal (éphémère).

### A10 — 2026-12-01 (team/api)
STATUS: DONE
CHANGED: supabase/functions/export-data/handler.ts (+test), _shared/testing.ts, docs/backend/STAND.md
TESTS: deno 66 ok, lint et check propres
NOTE: `account` exporte maintenant phone, emailConfirmedAt, `identities` (fournisseur, dates, profil affichable en liste blanche : email, nom, avatar, locale ; ni id interne, ni `sub`, ni jetons) et `userMetadata` (clés ressemblant à token/secret/password écartées). Le test vérifie qu'aucun jeton ne sort. STAND.md précise que le pseudo peut transiter dans le canal (éphémère). Le seul id du compte reste `account.id`.

## A11 — URGENT : extensions manquantes sur le vrai Postgres (lead, 2026-12-01)
CI GitHub : `supabase start` échoue (run 46738954327). Cause trouvée : `20261201171000_cron_jobs.sql` appelle `cron.schedule` et `net.http_post` mais **aucune migration ne crée `pg_cron` ni `pg_net`** (le stub PGlite les simule). 
- [ ] Nouvelle migration **horodatée avant** la tienne, ex. `20261201170500_cron_extensions.sql` (autorisé : aucune base distante n'a encore ces migrations) : `create extension if not exists pg_cron` et `create extension if not exists pg_net` dans le schéma recommandé par la doc Supabase actuelle (vérifie : pg_cron → `pg_catalog`, pg_net → `extensions` ; vault est déjà actif par défaut sur Supabase, vérifie aussi). 
- [ ] Coordonne avec db pour que le harnais PGlite accepte ces `create extension` (le stub peut pré-créer les schémas et ignorer/neutraliser ces deux extensions — c'est db qui modifie `supabase/tests/harness/**`, envoie-lui la demande via ton compte-rendu ou fais la modification minimale et signale-la).
- [ ] Relis toutes les migrations (les tiennes et celles de db) à la recherche d'autres écarts stub ↔ Supabase réel : `realtime.messages`/`realtime.topic()`, `storage.*` (colonnes réelles de `storage.objects`, fonctions `storage.foldername`), `auth.*`, rôles, `supabase_vault`, privilèges de `service_role`. Liste-les dans ton compte-rendu.

### A11 — 2026-12-01 (team/api)
STATUS: DONE (non vérifié sur un vrai Postgres : pas de Docker ici ; à confirmer par la CI `supabase start`)
CHANGED: supabase/migrations/20261201170500_cron_extensions.sql (nouveau), 20261201180000_storage_hardening.sql → **20261201180100_storage_hardening.sql** (renommé), supabase/functions/_shared/schema.test.ts (+2 tests)
TESTS: test:db 579 ok (harnais inchangé : son regex neutralise déjà `create extension pg_cron|pg_net|supabase_vault`, vérifié) ; deno 68 ok.
- Extensions : `pg_cron with schema pg_catalog` (l'extension l'exige ; la doc a été corrigée en ce sens), `pg_net with schema extensions` (doc officielle relue), `supabase_vault with schema vault` en `if not exists` (déjà actif sur Supabase). + `grant usage on schema cron to postgres` / `grant all … on all tables in schema cron to postgres` (reco doc pg_cron ; housekeeping supprime dans cron.job_run_details).
- **2e cause d'échec CI trouvée** : ma migration `20261201180000_storage_hardening.sql` avait la MÊME version que celle de db `20261201180000_security_fixes.sql` → clé dupliquée dans supabase_migrations.schema_migrations, `supabase start` échoue. Renommée en 180100 (aucune dépendance entre les deux). Garde-fous ajoutés (Deno, tourne en CI) : versions de migration uniques à 14 chiffres ; `create extension pg_cron/pg_net` précède tout usage de `cron.schedule` / `net.http_post` (testé en mutation).
- Écarts stub ↔ Supabase réel relus (migrations de db et miennes) :
  1. pg_cron / pg_net / vault : stubs ; réels maintenant créés (ci-dessus). `cron.schedule(nom, …)` en upsert exige pg_cron ≥ 1.5 (OK sur l'image CLI actuelle, à confirmer par la CI).
  2. Privilèges sur `cron.*` pour postgres (grant ajouté) ; sur `vault.decrypted_secrets`, `postgres` y accède (usage documenté), non testé.
  3. `storage.objects` : le stub a moins de colonnes (réel : `owner_id`, `user_metadata`, `level`, `path_tokens`…) — je n'utilise que bucket_id, name, metadata, created_at. À l'upload, Storage insère la ligne AVANT de connaître la taille : `metadata->>'size'` est NULL au contrôle d'insertion (quota = dépassement max d'un fichier, documenté). `upsert:true` exige select+insert+update (couvert). `storage.foldername/filename` existent ; `delete from storage.objects` est refusé par le trigger `protect_delete` (stub l'imite).
  4. `realtime.messages` : réelle = table partitionnée, RLS déjà active (ne pas la réactiver : respecté) ; `realtime.topic()` posé par Realtime à partir du topic. Le champ `event` n'est pas garanti lisible par les politiques (non utilisé).
  5. `auth.users` : le stub ne contient que quelques colonnes ; les tests insèrent (id, email) ; `delete from auth.users` par une fonction security definer de postgres est supposé permis (cas courant), non vérifié ici.
  6. Rôle `service_role` : réel = BYPASSRLS + privilèges par défaut sur `public` ; aucun droit sur `private` (voulu, vérifié par le stub). Les `grant usage on schema private to … service_role` de db suffisent aux fonctions security definer appelées via RPC.
  7. `net.http_post(url, body, params, headers, timeout_milliseconds)` : appel par paramètres nommés, signature identique à la réelle. Le stub n'exécute aucun HTTP ; la CI peut vérifier `net._http_response`.
  8. Type `jsonb`/`bigint` du retour de `net.http_post` (bigint) conforme.
  Aucun autre écart relevé dans les migrations existantes ; seule vraie exécution manquante : `supabase start` en CI.

## A12 — revalidation (lead, 2026-12-01)
- [ ] **S11-r MINEUR** : `export-data` exporte aussi les circuits publics publiés par l'utilisateur (`public_tracks` dont il est l'auteur) + test.

### A12 — 2026-12-01 (team/api)
STATUS: DONE
CHANGED: supabase/functions/_shared/account-data.ts (+ public_tracks), export-data/handler.test.ts, delete-account/handler.test.ts, supabase/tests/e2e/flow.test.mjs (miroir USER_TABLES)
TESTS: deno 70 ok, lint/check propres, prettier ok ; e2e non exécuté (Docker).
NOTE: `public_tracks` (created_by = utilisateur) est exporté avec colonnes explicites (sans géométries PostGIS : l'objet `track` JSON porte déjà les portes). Effet de bord voulu : `delete-account` vérifie maintenant que `created_by` est bien repassé à NULL (la ligne du catalogue reste, anonymisée). Le test de schéma valide les colonnes contre db-types.

## A13 — lint SQL en CI (lead, 2026-12-01) — run 46753148938
- [ ] `supabase db lint` (plpgsql_check) échoue sur `private.purge_tombstones` : il évalue mal le `execute format(... public.%I ...)` dans la boucle (« relation public."{tracks,karts,…}" does not exist »). Nouvelle migration (horodatage unique, postérieur aux existants) qui redéfinit la fonction avec **des `delete` statiques** par table (même comportement, même rapport jsonb, même garde `p_days >= 7`), + test pgTAP inchangé qui passe. Cherche aussi d'autres `execute format` dans nos fonctions (`public`, `private`) qui risquent la même erreur et traite-les pareil si c'est simple.

### A13 — 2026-12-01 (team/api)
STATUS: DONE (lint réel non exécutable ici : à confirmer par le job `db lint` de la CI)
CHANGED: supabase/migrations/20261201181000_purge_tombstones_static.sql (create or replace, version unique vérifiée)
TESTS: 060_cron.sql inchangé : 26 ok ; 065 ok ; deno schema (versions de migration uniques) ok.
NOTE: `purge_tombstones` = 5 `delete` statiques (tracks, karts, sessions, devices, setup_presets), même rapport jsonb `{tracks,karts,sessions,devices,setup_presets}`, même garde p_days >= 7 ; le test d'existence `to_regclass` disparaît (tables créées depuis la migration 2). Autres `execute format` du dépôt, tous chez db : `20261201141700_v2_sync_tables.sql:47,53` (quota/exist), `…141900_v2_sync_api.sql:426` (sync_pull, requête assemblée), `…180000_security_fixes.sql:243,254,261` — ils utilisent `%I.%I` avec des variables (tg_table_schema/nom) donc plpgsql_check ne peut pas les résoudre statiquement ; ils ne contiennent pas de tableau passé à %I, donc pas le même défaut, mais à surveiller si le lint les signale. Rien d'autre à moi.
