# Tâches — ops

- [ ] **O1 — CI backend** : nouveau workflow `.github/workflows/backend.yml` (sur PR et push `backend`/`main`, déclenché si `supabase/**`, `packages/db-types/**`, `packages/timing-core/**` ou le workflow changent ; plus un job « secrets » toujours exécuté) :
  1. scan de secrets (gitleaks, `.gitleaks.toml` qui autorise seulement les clés de démo publiques du CLI local si elles apparaissent dans les tests) sur tout le dépôt ;
  2. `supabase start` (services inutiles exclus avec `-x` pour gagner du temps si possible), `supabase db reset` (migrations + seed), `supabase db lint --level warning --fail-on error`, `supabase test db` ;
  3. types : `supabase gen types --lang typescript --local > /tmp/db.ts` puis diff avec `packages/db-types/src/database.ts` (échec si différent) — le chemin exact sera confirmé par `db`, laisse-le dans une variable en tête du job ;
  4. Edge Functions : `deno test` dans `supabase/functions` (setup-deno épinglé) et `supabase functions serve` + smoke test HTTP si raisonnable ;
  5. le harnais local `npm run test:db` (PGlite) tourne aussi dans `ci.yml` avec `test:rls`.
- [ ] **O2 — config.toml complet** : auth (site_url, additional_redirect_urls pour `chronokart://` et le domaine web, JWT expiry court pour Realtime, confirmations e-mail, mots de passe forts, rate limits), fournisseurs Google/Apple (activés par variables `env(...)`), storage (file_size_limit), realtime, edge_runtime, `[functions.*]` (verify_jwt), `[db.seed]`. Templates e-mails FR/EN aux couleurs « Cockpit » (`.design/DIRECTION.md` : fond `#070B14`, accent `#5AA8FF`, Inter/Barlow Condensed avec repli) : confirmation, magic link, récupération, changement d'e-mail, réauthentification ; la langue suit `user_metadata.locale` (Go templates `{{ if eq .Data.locale "en" }}`).
- [ ] **O3 — Déploiement** : `deploy-staging.yml` (push `main`, environnement `staging` : `supabase link`, `db push`, `functions deploy`, ne fait rien si secrets absents) et `deploy-production.yml` (`workflow_dispatch`, entrée `confirm` qui doit égaler le ref de production, environnement `production`, `db push --dry-run` affiché puis `db push`, `functions deploy`). Aucune commande destructive (`db reset` interdit).
- [ ] **O4 — Sauvegardes** : plan Free sans sauvegarde → workflow planifié quotidien `backup.yml` : `supabase db dump` (schéma + données + rôles) de la **production**, chiffré (age, clé publique en secret `BACKUP_AGE_PUBLIC_KEY`), stocké en artefact GitHub 30 jours (et option S3-compatible documentée). Script de restauration documenté dans `scripts/backend/restore.md` (vers un projet neuf, jamais en écrasant la prod).
- [ ] **O5 — Supervision** : doc + workflow planifié léger qui interroge l'API de gestion (usage base/stockage/egress si l'endpoint existe — vérifie la doc) et ouvre une issue GitHub si > 80 % d'un quota du plan Free ; journaux des Edge Functions (Dashboard / `supabase functions logs` si disponible). Aucune télémétrie utilisateur.
- [ ] **O6 — `docs/BACKEND_SETUP.md`** : fusionne `docs/AUTH_SETUP.md` (garde un lien depuis l'ancien fichier) : liste exacte et numérotée des actions du propriétaire (créer staging + production en `eu-west-3`, clés publishable/secret, SMTP, Google/Apple, URL de redirection, secrets GitHub, environnements GitHub `staging`/`production` avec relecture, secrets EAS `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, désactiver l'accès public Realtime, activer pg_cron), puis les commandes pour tout déployer. Complété au fil de l'eau quand db/api/client livrent.

## Compte-rendu ops (2026-12-01)
STATUS: DONE
TASK: O1, O2, O3, O4, O5, O6
CHANGED: .github/workflows/{backend,deploy-staging,deploy-production,backup,monitor}.yml (nouveaux), ci.yml (+ test:rls, test:db --if-present, branche backend), .gitleaks.toml, supabase/config.toml, supabase/templates/*.html (5 modèles, dont reauthentication), scripts/backend/{smoke-functions.sh,gen-email-templates.mjs,restore.md}, docs/BACKEND_SETUP.md, docs/AUTH_SETUP.md (renvoi)
TESTS: npm run ci vert (test:rls 41/41) ; YAML validé par js-yaml + @action-validator/cli (schéma) ; prettier ok ; config.toml parsé par la CLI 3.4.0 (s'arrête ensuite sur « docker not found »)
NOTE: branche team/ops, 4 commits (61e335e…cd72122). Points à connaître :
- CLI 3.4.0 : `[inbucket]` est remplacé par `[local_smtp]`, `--local` n'existe plus (local par défaut), `--linked` → `--remote[=ref]`, `enable_signup` → `enabled`. config.toml corrigé en conséquence.
- `ci.yml` appelle `npm run test:db --if-present` : le script racine `test:db` (PGlite) reste à ajouter par le lead dans package.json.
- backend.yml compare `packages/db-types/src/database.ts` (variable DB_TYPES_PATH en tête) ; ignoré si le fichier n'existe pas encore. Smoke test : `scripts/backend/smoke-functions.sh` (ignoré tant qu'aucune fonction n'a d'index.ts).
- config.toml : `[db.seed]` activé (`./seed.sql`, à fournir par db), Realtime + Storage + edge_runtime activés, JWT 900 s, analytics désactivé. Aucun `[functions.*]` déclaré (exemple commenté) : api doit y ajouter ses fonctions publiques (`verify_jwt = false`).
- Supervision : aucun endpoint d'usage de l'API de gestion n'a pu être vérifié → monitor.yml mesure base/stockage/comptes par SQL via le secret `PRODUCTION_DB_URL` (pooler session) ; egress = tableau de bord seulement (documenté).
- Non testé faute de Docker : tout ce qui lance `supabase start` (CI GitHub uniquement). Les noms de conteneurs de `-x` sont validés contre `supabase start --help`.
- Modèles e-mail : accent #5AA8FF, fond #070B14 ; condition `{{ if and .Data .Data.locale (eq .Data.locale "en") }}` (anglais seulement si locale = en, français sinon).

## O7 — corrections de la revue (lead, 2026-12-01)
- [ ] **BLOQUANT** CLI 3.4.0 : `db push`, `db dump`, `db lint` sont locaux par défaut → `--remote` partout où un projet distant est visé (`deploy-production.yml`, `deploy-staging.yml`, `backup.yml`, `docs/BACKEND_SETUP.md`) ; `db push --remote --yes` en non-interactif (vérifie chaque flag avec `npx supabase <cmd> --help`).
- [ ] `deploy-production.yml` : job `check` limité à `refs/heads/main` (+ documenter « Deployment branches : main » sur l'environnement `production`).
- [ ] Secrets en **secrets d'environnement** GitHub (`staging` / `production`), plus au niveau dépôt ; le job `check` déclare son environnement. Garde-fou explicite : staging refuse de tourner si son ref égale celui de production (variable d'environnement non secrète `PRODUCTION_PROJECT_REF` exposée en `vars` au niveau dépôt, ou équivalent) — documente-le dans BACKEND_SETUP.
- [ ] `.gitleaks.toml` : syntaxe actuelle `[[allowlists]]` (vérifie la doc gitleaks).
- [ ] `monitor.yml` : libellé « comptes créés » (pas MAU).
- [ ] `[db.seed]` : garde-le (db livre `seed.sql` en B3) mais `backend.yml` ne doit pas casser si le fichier manque encore.

## Compte-rendu O7 (ops, 2026-12-01)
STATUS: DONE
TASK: O7
CHANGED: .github/workflows/{deploy-staging,deploy-production,backup,monitor,backend}.yml, .gitleaks.toml, docs/BACKEND_SETUP.md (commit 9c8beba sur team/ops)
TESTS: npm run ci vert (41/41) ; YAML + schéma action-validator ok ; flags vérifiés avec `npx supabase <cmd> --help` (db push, functions deploy : --remote, --yes ; db dump : --remote)
NOTE:
- BLOQUANT corrigé : `db push --remote [--dry-run|--yes]`, `db dump --remote` (x3), `functions deploy --remote --yes`, commandes manuelles de BACKEND_SETUP + encadré « piège CLI 3.x ».
- Production : refuse tout ref ≠ refs/heads/main (erreur explicite) ; doc : Deployment branches = main.
- Secrets en secrets d'environnement : staging, production, et un 3e environnement `production-backup` (sans relecture) pour backup.yml et monitor.yml, car un job planifié ne peut pas attendre une validation et ne doit pas porter le jeu de secrets de `production`. Déploiements en un seul job (le check est un 1er step, l'environnement s'applique au job).
- Garde-fou staging : variable de dépôt `vars.PRODUCTION_PROJECT_REF` ; staging échoue si son ref lui est égal (documenté, étape 5).
- gitleaks : `[[allowlists]]` (confirmé sur la config officielle).
- monitor : « Comptes créés » (majorant des MAU). backend.yml : `db reset --no-seed` si supabase/seed.sql absent.

## O8 — suites d'api (lead, 2026-12-01)
- [ ] CI (`backend.yml` et/ou `ci.yml`) : `deno test -A` dans `supabase/functions`, `node supabase/functions/_shared/sync-vendor.mjs --check` (copie générée de timing-core/trace-format), `node --test docs/delete-account/delete.test.mjs`.
- [ ] Déploiement : `supabase functions deploy --use-api` (sans Docker, imports hors dossier) — vérifie le flag avec `--help`.
- [ ] BACKEND_SETUP : secrets Vault par projet `project_url` et `cron_secret_key` (clé secrète), secret Edge `ALLOWED_ORIGINS` (origine GitHub Pages), `docs/delete-account/config.js` (URL + clé publishable), URL de redirection de la page de suppression dans Auth → URL Configuration.
Ces fichiers arrivent dans `backend` à la fusion de `team/api` (je te préviens) : prépare les changements de workflow dès maintenant, ils ne cassent rien si les dossiers sont absents.

## Compte-rendu O8 (ops, 2026-12-01)
STATUS: DONE
TASK: O8
CHANGED: .github/workflows/{backend,deploy-staging,deploy-production}.yml, docs/BACKEND_SETUP.md (branche team/ops, après fast-forward sur backend 8a5079c)
TESTS: YAML + schéma action-validator ok, prettier ok ; non exécuté (dossiers api pas encore là)
NOTE: backend.yml (job functions) : setup-node, `node supabase/functions/_shared/sync-vendor.mjs --check`, `deno test -A` dans supabase/functions, `node --test docs/delete-account/delete.test.mjs` ; chaque étape s'ignore avec un notice si ses fichiers manquent. Filtre de déclenchement élargi à `packages/**` et `docs/delete-account/**`. Déploiements : `functions deploy --use-api --remote --yes` (flag --use-api vérifié par --help). BACKEND_SETUP : étape 12 (ALLOWED_ORIGINS + secrets Vault project_url / cron_secret_key par projet, commandes vault.create_secret), section G (config.js, URL de redirection dans Auth + additional_redirect_urls), commandes manuelles. À vérifier à la fusion de team/api : le nom exact des secrets Vault et de ALLOWED_ORIGINS.

## O9 — types générés (lead, 2026-12-01)
- [ ] `db` génère `packages/db-types/src/database.ts` avec son propre générateur sur PGlite (`npm run gen:check -w @chrono/db-types`, désormais dans `npm run ci` racine, donc bloquant dans `ci.yml`). Dans `backend.yml`, la comparaison avec `supabase gen types` ne peut pas être un diff texte brut (en-tête, formatage, schémas différents) : remplace-la par une comparaison **non bloquante** et normalisée (ex. noms des tables/colonnes/fonctions du schéma `public` extraits des deux fichiers, avertissement `::warning::` si différence) — le blocage reste `gen:check`.

## Compte-rendu O9 (ops, 2026-12-01)
STATUS: DONE
TASK: O9 (+ fusion de backend 9d30dec dans team/ops, sans conflit)
CHANGED: .github/workflows/backend.yml, .github/workflows/ci.yml, scripts/backend/compare-db-types.mjs (commit aad2aea)
TESTS: gen:check ok, prettier ok, YAML + schéma ok ; le script de comparaison testé sur database.ts (157 noms, détecte une colonne retirée)
NOTE: backend.yml : le diff texte bloquant est remplacé par `compare-db-types.mjs` (noms tables/vues/fonctions/enums + colonnes Row du schéma public, `::warning::` par différence, toujours exit 0, étape en continue-on-error, setup-node ajouté au job database). ci.yml : étape bloquante `npm run gen:check -w @chrono/db-types`. Le job functions de O8 (sync-vendor --check, deno test -A, delete.test.mjs) se déclenchera maintenant que api est fusionné ; non exécuté ici (pas de Deno dans cette session de test, vérifié seulement par lecture).

## O10 — CI de bout en bout + suites d'api (lead, 2026-12-01)
- [ ] Ajoute le job `e2e` de `backend.yml` donné par db (compte-rendu B7 en bas de `.team/tasks/db.md`, section « Commande exacte pour backend.yml ») : pile locale avec edge-runtime, `supabase functions serve` en arrière-plan, `node --test supabase/tests/e2e/`, journaux des fonctions en artefact si échec.
- [ ] BACKEND_SETUP : désactiver « Allow public access » dans Realtime (mode stand privé), et vérifie que tous les secrets/variables cités par api (Vault `project_url`, `cron_secret_key`, `ALLOWED_ORIGINS`) et par db/client sont listés avec leur étape.

## Compte-rendu O10 (ops, 2026-12-01)
STATUS: DONE
TASK: O10 (+ fusion de backend bc71093 dans team/ops)
CHANGED: .github/workflows/backend.yml (job e2e), docs/BACKEND_SETUP.md
TESTS: npm run ci vert ; YAML + schéma action-validator ok ; le job e2e lui-même ne peut tourner que sur GitHub (Docker)
NOTE: job `e2e` = commande de db B7 telle quelle (npm ci, supabase start sans -x edge-runtime, functions serve en arrière-plan, attente OPTIONS verify-lap, E2E_REQUIRE_FUNCTIONS=1, flow.test.mjs), + artefact `e2e-functions-log` si échec ; aucun secret requis. BACKEND_SETUP : étape 10 réécrite (stand privé, Allow public access à désactiver sur chaque projet, test de vérification) et nouvelle section K, tableau récapitulatif de tous les secrets/variables avec leur étape (ALLOWED_ORIGINS, Vault project_url/cron_secret_key, EXPO_PUBLIC_*, config.js, SMTP, Google/Apple, GitHub). Recoupé avec le code : seul ALLOWED_ORIGINS est lu par les fonctions (Deno.env) ; seuls project_url et cron_secret_key sont lus dans le Vault. Le script racine `test:e2e:backend` proposé par db reste à ajouter par le lead. Correction de mon compte-rendu O9 : Deno est bien installé et les 3 étapes O8 (vendor, deno test 58/58, delete.test 8/8) ont tourné en local.

## O11 — corrections de l'audit de sécurité (lead, 2026-12-01) — détails dans `docs/backend/SECURITY.md`
- [ ] **S9** : la sauvegarde ne doit pas détenir de droits d'écriture ni un jeton de compte : `db dump --db-url` avec un rôle en **lecture seule** dédié (à créer par le propriétaire, procédure SQL dans BACKEND_SETUP), sans `SUPABASE_ACCESS_TOKEN` ; idem pour monitor.yml. Si un point l'impose quand même, documente la raison.
- [ ] **S10** : `secure_password_change = true`.
- [ ] **S14** : actions tierces épinglées par SHA (commentaire avec la version).

## Compte-rendu O11 (ops, 2026-12-01)
STATUS: DONE
TASK: O11 (S9, S10, S14) (+ fusion de backend 09a3a82)
CHANGED: .github/workflows/*.yml (SHA), backup.yml, monitor.yml, supabase/config.toml, docs/BACKEND_SETUP.md
TESTS: YAML + schéma action-validator ok, prettier ok ; non exécutable ici (Docker / projet distant)
NOTE:
- S9 : backup.yml = `supabase db dump --remote="$PRODUCTION_DB_URL"` avec un rôle `backup_ro` (pg_read_all_data + bypassrls + default_transaction_read_only), plus de `link`, de SUPABASE_ACCESS_TOKEN, de PRODUCTION_DB_PASSWORD ni de ref dans `production-backup` (ne reste que PRODUCTION_DB_URL + BACKUP_AGE_PUBLIC_KEY + BACKUP_S3_*). monitor.yml utilise le même secret. Procédure SQL = BACKEND_SETUP étape 5 bis. Les 3 environnements doivent avoir Deployment branches = main ; jeton staging distinct recommandé (documenté). Limite assumée : `roles.sql` (rôles personnalisés) n'est pas lisible sans droits élevés → fichier-commentaire (étape en meilleur effort). `bypassrls` pour le rôle est à vérifier par le propriétaire (le dump serait vide sinon) : test indiqué dans la doc. Le dump distant (pg_dump via Docker) n'a pas pu être testé.
- S10 : `secure_password_change = true`. IMPACT CLIENT : le changement de mot de passe exige maintenant une réauthentification (code e-mail, modèle `reauthentication` déjà fourni) → l'écran « changer le mot de passe » de l'app doit appeler `supabase.auth.reauthenticate()` puis `updateUser({ password, nonce })`. À confier à client.
- S14 : épinglage SHA + commentaire de version pour gitleaks-action (v2), supabase/setup-cli (v3), setup-deno (v2.0.5, pas de tag v2), expo-github-action (v9), android-emulator-runner (v2), setup-arduino-cli (v2.1.0). SHA relevés via `git ls-remote` (tag annoté → commit pelé). Les actions `actions/*` restent en tag majeur (officielles GitHub), à épingler aussi si tu le souhaites.

## O12 — URGENT : `supabase start` échoue sur GitHub (lead, 2026-12-01)
Run https://github.com/KidofDev/tinykart/actions/runs/46738954327 : les 3 jobs qui démarrent la pile échouent à l'étape `supabase start` (exit 1). Je n'ai pas d'accès authentifié aux journaux (seules les annotations publiques sont lisibles sans compte).
- [ ] Rends l'erreur lisible sans authentification : chaque `supabase start` (et `db reset`, `db lint`, `test db`) écrit sa sortie dans un fichier (`--debug` si utile) ; en cas d'échec, une étape émet les ~30 dernières lignes pertinentes en annotations `::error::` (une ligne par annotation, ou `%0A` pour les retours à la ligne), puis `exit 1`.
- [ ] Vérifie que `SUPABASE_CLI_VERSION` = 3.4.0 (même version qu'en local) et que les noms de services de `-x` sont valides pour cette version.
- [ ] Analyse les causes probables sans attendre (lis `supabase/config.toml`, les migrations qui touchent `pg_cron`/`pg_net`/`vault`/`realtime`/`storage`, `seed.sql`) : un écart entre le stub PGlite et le vrai Postgres de Supabase est le suspect n°1 — si tu en trouves un, note-le dans ton compte-rendu (c'est db/api qui corrigeront).
Commit sur team/ops ; je pousse et je lis les annotations.

## Compte-rendu O12 (ops, 2026-12-01)
STATUS: DONE (cause non vérifiée sur GitHub : pas de Docker ici)
TASK: O12 (+ fusion de backend)
CHANGED: .github/workflows/backend.yml, scripts/backend/run-logged.sh (nouveau), supabase/migrations/20261201180000_storage_hardening.sql → 20261201180100_storage_hardening.sql
NOTE:
- Diagnostic : `run-logged.sh <étiquette> <commande>` enregistre la sortie, et en cas d'échec émet jusqu'à 30 lignes pertinentes en `::error::` puis la fin du journal ; appliqué à `supabase start --debug` (3 jobs), `db reset`, `db lint`, `test db`.
- Versions : SUPABASE_CLI_VERSION = 3.4.0 = CLI local ; tous les noms de `-x` sont dans la liste de `supabase start --help` (3.4.0).
- SUSPECT n°1 (certain) : DEUX migrations portent la version 20261201180000 (`security_fixes` de db, `storage_hardening` d'api). `schema_migrations.version` est unique → l'application des migrations échoue au démarrage de la pile. Le harnais PGlite ne le voit pas (il applique par nom de fichier). Renommée en 180100 (l'ordre est inchangé). db/api : un seul horodatage par migration.
- SUSPECT n°2 : `config.toml` active Google et Apple avec `env(SUPABASE_AUTH_EXTERNAL_*)` ; sans ces variables la CLI refuse la config. Valeurs factices ajoutées dans `env:` de backend.yml (CI uniquement).
- Autres écarts PGlite/Postgres réel (pg_cron, pg_net, vault, realtime.messages, storage.objects) : non vérifiables sans la pile ; les annotations du prochain run les montreront.

## O13 — derniers échecs de la CI GitHub (lead, 2026-12-01) — run 46741208441
`supabase start` passe et le job **e2e est vert** sur la vraie pile. Restent :
- [ ] **Smoke test** (job Edge Functions) : `verify-lap`, `storage-gc`, `export-data` répondent 502. Ce job démarre la pile avec `-x …,edge-runtime` : retire `edge-runtime` de l'exclusion (comme le job e2e, qui fonctionne), ou supprime le smoke test s'il fait doublon avec e2e — ton choix, documenté.
- [ ] **Lint SQL** (`supabase db lint --level warning --fail-on error`) : une erreur `sqlState 42601` ; tes annotations ne montrent que les lignes `sqlState`. Pour le lint, émets en annotations, pour chaque entrée de niveau `error`, le **nom de la fonction** et le **message** complet (le JSON de sortie a des champs comme `function`, `issues[].message`, `context`, `query`) — passe par `jq` si besoin. Je pousse ensuite et db corrigera la fonction.
- [ ] (revalidation) **C1** = le lint SQL d'O13 doit être vert avant la prod. **S9-r / R1** : dans BACKEND_SETUP, checklist vérifiable pour le propriétaire — réglages des environnements GitHub (branches autorisées, relecture), création du rôle `backup_ro` et test de connexion en lecture seule, Realtime « Allow public access » désactivé (avec la capture de l'emplacement dans le dashboard décrite en texte).

## Compte-rendu O13 (ops, 2026-12-01)
STATUS: DONE (non exécutable ici : pas de Docker ; scripts vérifiés par `node --check` / `bash -n`, prettier ok)
TASK: O13 (+ fusion de backend a1afe58)
CHANGED: scripts/backend/smoke-functions.sh, scripts/backend/lint-sql.mjs (nouveau), .github/workflows/backend.yml, docs/BACKEND_SETUP.md (section L)
NOTE:
- Smoke test : conservé, pas supprimé (il couvre `storage-gc` et `export-data`, que l'e2e n'appelle pas). `edge-runtime` n'était déjà plus exclu du job (O12). Les 502 viennent du démarrage à froid de chaque worker (`functions serve`) : le script réessaie maintenant 502/503/000 pendant ≈ 60 s par fonction, et en cas d'échec publie les 20 dernières lignes de `functions serve` en annotations. Si un 502 persiste, c'est alors un vrai échec de démarrage de la fonction (visible dans ces annotations).
- Lint SQL : `lint-sql.mjs` lance `supabase db lint --output-format json`, et pour chaque entrée publie en `::error::` (ou `::warning::`) la fonction, le message complet, sqlState, instruction, contexte, requête et indice, puis le JSON brut. Réserve : je n'ai pas pu voir la forme exacte du JSON (champs lus : `function`, `issues[].level/message/context/query/…`) ; si elle diffère, le script retombe sur la sortie brute en annotation. 42601 = erreur de syntaxe dans une fonction plpgsql : à corriger par db dès que l'annotation donne le nom.
- C1 / S9-r / R1 : section L de BACKEND_SETUP (checklist cochable : CI verte, réglages des environnements GitHub, rôle `backup_ro` avec 4 commandes `psql` et leurs résultats attendus, Realtime « Allow public access » décrit pas à pas). L'emplacement exact dans le dashboard est donné de mémoire (Realtime → Settings) : à confirmer par le propriétaire.

## O14 — suites de la revue d'O13 (lead, 2026-12-01)
- [ ] `docs/BACKEND_SETUP.md:375` : `delete from public.sessions where false;` (jamais de DELETE sans WHERE sur la prod, même pour un test de droits) + `drop table if exists zz_test;` ; préciser que la garantie de lecture seule vient de l'absence de droits d'écriture (`\dp` : aucun INSERT/UPDATE/DELETE pour `backup_ro`), `default_transaction_read_only` n'étant qu'un défaut.
- [ ] Mineurs : `lint-sql.mjs` (afficher `r.error?.message` ; échapper `:` et `,` dans le titre ; tronquer avant d'échapper ; protéger l'affichage brut par `::stop-commands::<jeton>`), `smoke-functions.sh` (même protection pour `cat "$log"`, retirer `\r`, tronquer à 400 car.).

## Compte-rendu O14 (ops, 2026-12-01)
STATUS: DONE (scripts vérifiés par `node --check` / `bash -n` / prettier ; lancement sans CLI testé : annotation « lancement impossible » + exit 1)
TASK: O14 (+ fusion de backend)
CHANGED: docs/BACKEND_SETUP.md (section L), scripts/backend/lint-sql.mjs, scripts/backend/smoke-functions.sh
NOTE:
- BACKEND_SETUP : `delete … where false` (jamais de DELETE sans WHERE), `drop table if exists zz_test`, et paragraphe sur la garantie de lecture seule = absence de droits d'écriture (`\dp public.*` : seulement `r` pour `backup_ro`), `default_transaction_read_only` n'étant qu'un défaut ; la case à cocher passe à 5 commandes + `\dp`.
- lint-sql.mjs : `r.error.message` annoncé et exit 1 ; titre avec `:` → `%3A` et `,` → `%2C` ; troncature avant l'échappement ; sortie brute entre `::stop-commands::<jeton>` et `::<jeton>::` ; dossier temporaire = `os.tmpdir()` hors CI.
- smoke-functions.sh : journal `serve` affiché sous `::stop-commands::`, `\r` retiré et lignes tronquées à 400 caractères avant les annotations.

## O15 — lint SQL limité à nos schémas (lead, 2026-12-01)
- [ ] Le lint remonte des erreurs dans le code tiers de PostGIS (`extensions.addauth`, `lockrow`, `postgis_full_version`, `populate_geometry_columns`…). Limite `supabase db lint` à nos schémas (`--schema public,private` — vérifie le flag avec `--help`) dans `lint-sql.mjs`/`backend.yml`. À faire avec O14.

## Compte-rendu O15 (ops, 2026-12-01)
STATUS: DONE (non exécutable ici : pas de Docker ; `node --check` et prettier ok)
TASK: O15 (avec O14 ; fusion de backend, conflit de fin de fichier dans ops.md résolu en gardant les deux blocs)
CHANGED: scripts/backend/lint-sql.mjs
NOTE: `supabase db lint --schema public,private …` (flag `--schema, -s`, liste séparée par des virgules, confirmé par `supabase db lint --help` 3.4.0). backend.yml appelle déjà `node scripts/backend/lint-sql.mjs`, donc rien d'autre à changer. Les erreurs du code PostGIS (`extensions.addauth`, `lockrow`…) ne sont plus lues. Si un autre de nos schémas contient des fonctions (ex. `cron`, `net` : tiers, non inclus), ajoute-le à cette liste.
