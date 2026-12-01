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

---
## Compte-rendu — B7 (test de bout en bout) : écrit, NON exécuté contre une vraie pile
STATUS: DONE (écriture) — l'exécution réelle reste à faire en CI : pas de Docker sur ce poste
TASK: B7
CHANGED: supabase/tests/e2e/flow.test.mjs, supabase/tests/e2e/register-ts.mjs (backend déjà fusionné dans team/db)
TESTS: vérifié ici seulement : syntaxe, formatage prettier, ignoré proprement sans `SUPABASE_URL`, démarrage jusqu'au premier appel réseau (échoue sur une pile absente, comme attendu), et hors réseau : circuit de démo + session simulée + encodage/décodage/empreinte CKT1 + `verifyLaps` (4 tours vérifiés à 62 000 ms) + `uuidv7` de l'app. Les appels PostgREST / Storage / Edge Functions n'ont PAS tourné : un échec de tel ou tel `assert` en CI peut venir d'une hypothèse sur la vraie pile (message d'erreur exact, clés `supabase status`), pas forcément d'un bug du backend.
NOTE: scénario = inscription (API admin, e-mail confirmé) → publish_track + push « hors ligne » (uuidv7, tours, kart de location, profil) + rejeu → upload CKT1 + attach_trace (taille fausse refusée, intrus refusé) → 2e client même compte : attend 11 s (fenêtre de stabilité), sync_pull complet + curseur suivant vide + téléchargement de la trace (même empreinte) → autre compte isolé → verify-lap (4 vérifiés, kart de location n°12) → classement (pseudo public, rang 1, 62 000 ms, 7 colonnes seulement) → delete-account (verified, tables à 0, objets supprimés) → contrôle admin : utilisateur Auth, 12 tables, buckets `traces`/`avatars` vides, `public_tracks.created_by` NULL, jeton invalide. Sans Edge Functions : étapes verify-lap/classement ignorées, suppression par `delete_my_account` (fichiers seulement mis en file, non contrôlés) ; `E2E_REQUIRE_FUNCTIONS=1` fait échouer au lieu d'ignorer. Durée ≈ 25 s.

### Commande exacte pour `backend.yml` (ops)
Job séparé (Docker, `edge-runtime` NON exclu, `npm ci` à la racine pour `@supabase/supabase-js` et `@swc/core`) :
```yaml
  e2e:
    name: Bout en bout (pile locale + Edge Functions)
    needs: changes
    if: needs.changes.outputs.backend == 'true'
    runs-on: ubuntu-latest
    timeout-minutes: 25
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with: { node-version: lts/* }
      - run: npm ci
      - uses: supabase/setup-cli@v3
        with: { version: ${{ env.SUPABASE_CLI_VERSION }} }
      - run: supabase start -x imgproxy,logflare,vector,studio,mailpit
      - name: Edge Functions
        run: |
          supabase functions serve > "$RUNNER_TEMP/functions.log" 2>&1 &
          echo $! > "$RUNNER_TEMP/functions.pid"
      - name: Test de bout en bout
        run: |
          eval "$(supabase status -o env)"
          export SUPABASE_URL="$API_URL" \
                 SUPABASE_PUBLISHABLE_KEY="${PUBLISHABLE_KEY:-$ANON_KEY}" \
                 SUPABASE_SECRET_KEY="${SECRET_KEY:-$SERVICE_ROLE_KEY}" \
                 E2E_REQUIRE_FUNCTIONS=1
          for i in $(seq 1 30); do
            code=$(curl -s -o /dev/null -w '%{http_code}' -X OPTIONS "$API_URL/functions/v1/verify-lap" || true)
            [ "$code" != "000" ] && [ "$code" != "404" ] && [ "$code" -lt 500 ] && break; sleep 2
          done
          node --import ./supabase/tests/e2e/register-ts.mjs --test supabase/tests/e2e/flow.test.mjs
      - if: always()
        run: cat "$RUNNER_TEMP/functions.log" || true
      - if: always()
        run: supabase stop --no-backup
```
Note lead : `package.json` racine (à toi) — script proposé `"test:e2e:backend": "node --import ./supabase/tests/e2e/register-ts.mjs --test supabase/tests/e2e/flow.test.mjs"` ; je n'y ai pas touché.

## B8 — corrections de l'audit de sécurité (lead, 2026-12-01) — détails dans `docs/backend/SECURITY.md` (section Verdict)
- [ ] **S1 BLOQUANT** : `fixes_gz`/`imu_gz` v1 → plafond 2 Mo, droits de colonne retirés là où possible sans casser l'app v1, quota d'octets par utilisateur.
- [ ] **S2 BLOQUANT** : `block_user` ne doit jamais écraser/supprimer un blocage posé par l'autre (`on conflict … where status <> 'blocked'`, `unblock_user` ne lève que son propre blocage).
- [ ] **S3 BLOQUANT** : quota vérifié aussi à l'update (réactivation d'une ligne supprimée).
- [ ] MINEURS à faire aussi : S6 (`driven_at` arrondi au jour dans les classements), S7 (uid non déductible de `avatar_path` si faisable sans casser api — coordonne dans ton compte-rendu), S8 (`publish_track` ne copie que les champs géométriques nécessaires), S11 (l'export ne révèle pas les blocages posés par les autres — vue/fonction utilisée par export-data), **S13** (tests pgTAP manquants : `devices`, `setup_presets`, `private.*`, update/delete directs sur `lap_verifications`, `friendships`, `live_*`, et anon sur chacune).
Nouvelles migrations uniquement. Tests de non-régression pour chaque faille.

---
## Compte-rendu — B8 (audit de sécurité) : prêt à fusionner
STATUS: DONE
TASK: B8 (S1 S2 S3 bloquants ; S6 S8 S11 S13 ; S7 partiel)
CHANGED: supabase/migrations/20261201180000_security_fixes.sql, supabase/tests/database/110_security.sql (nouveau, 75 tests), 070_social.sql (block_user silencieux), 080_leaderboards.sql (S6), packages/db-types/src/database.ts (régénéré : + export_friendships)
TESTS: ok — test:db 12 fichiers / 569 tests (dont ceux d'api) ; test:rls 41 (contrat v1 intact, y compris blobs `fixesGz`) ; db-types typecheck + gen:check. Sans la migration, 110_security échoue.
NOTE:
- S1 : v1 → les blobs passent par `private.set_legacy_blobs` ; PostgREST direct ne peut plus les écrire. Quota 40 Mo (testé avec 20 × 2 M caractères), blob > 2 M refusé, tombe libère le quota. Le client v1 reçoit une erreur P0001 `too_large`/`quota_exceeded` sur dépassement (rien de plus à faire côté app v1).
- S2/S3 : testés dans les deux sens (le blocage de B tient après block+unblock de A ; résurrection par UPDATE et par upsert refusée au quota ; 201e ligne refusée, tombes comprises ; modification d'une ligne existante toujours possible).
- S7 : `block_user` n'est plus un oracle, MAIS `avatar_path` contient toujours l'uid (voir DECISIONS) — décision d'architecture à prendre (avatars privés + URL signées ?) ; je ne l'ai pas changé pour ne pas casser `api`/`client`.
- S8 : le circuit public est reconstruit à partir de champs contrôlés ; testé avec des clés libres (`secret`, `notes`, `email`, clés ajoutées dans les portes et le tracé).
- S11 → **api** : dans `export-data`, lire les amitiés via `admin.rpc('export_friendships', { p_user: userId })` au lieu de `from('friendships').or(...)` (la fonction filtre `status <> 'blocked' or blocked_by = uid`) ; `account-data.ts` : S16 (`setups` n'a pas de colonne `id` : `orderBy: ['session_id']`) reste à toi.
- S13 : couverts dans 110 — devices, setup_presets (B ne lit/insère/modifie/supprime pas, anon), `private.*` (authenticated et anon, + fonctions internes non exécutables), update/delete directs de lap_verifications / friendships / live_sessions / live_session_members, anon sur chacune. Reste hors harnais : « B ne supprime pas le fichier de A » (Storage réel) → à ajouter au test e2e contre la vraie pile (non fait ici).

## B9 — e2e Storage croisé (lead, 2026-12-01)
- [ ] Dans `supabase/tests/e2e/flow.test.mjs` : un 2e compte B ne peut ni lire, ni écraser, ni supprimer la trace ni l'avatar de A via l'API Storage (attendus : erreurs / objets intacts) ; vérifie aussi qu'un chemin `traces/<uid de A>/...` refusé à l'upload pour B. Exécution réelle en CI.

---
## Compte-rendu — B9 (e2e Storage croisé) : écrit, NON exécuté contre une vraie pile
STATUS: DONE (écriture) — exécution réelle en CI (job `e2e`), pas de Docker sur ce poste
TASK: B9
CHANGED: supabase/tests/e2e/flow.test.mjs (étape « isolation » : nouvelle fonction `storageIsolation`, + `avatars.removed >= 1` à la suppression du compte)
TESTS: syntaxe + prettier ok, fichier toujours ignoré sans `SUPABASE_URL` ; test:db 13 fichiers / 579 tests verts après fusion de backend.
NOTE: A dépose un petit PNG dans `avatars/<uid>/<uuidv7>.png`. Le 2e compte B : ne liste pas `traces/<uid de A>` ni `avatars/<uid de A>` ; ne peut ni écraser (upsert) ni supprimer la trace et l'avatar de A (erreur, ou `remove` renvoyant 0 objet) ; ne peut pas déposer de nouveau fichier dans `traces/<uid de A>/` ni `avatars/<uid de A>/`. Ensuite, en admin : la trace de A est identique (SHA-256), l'avatar est présent, et A relit toujours sa trace. Hypothèse non vérifiée ici : la forme exacte des retours de `remove`/`list` refusés par la RLS Storage (le test accepte erreur OU liste/suppression vide) ; si un `assert` bute en CI, c'est le premier endroit à regarder.
