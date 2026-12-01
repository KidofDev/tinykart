# Harnais de tests de base de données (PGlite)

Pas de Docker sur ce poste : la boucle locale tourne dans **PGlite 0.6.1** (Postgres 17 en WASM) avec
**PostGIS 3.7** (`@electric-sql/pglite-postgis`) et **pgTAP** (`@electric-sql/pglite-pgtap`). Les
**mêmes fichiers pgTAP** (`supabase/tests/database/*.sql`) passent ici et dans `supabase test db`
(CI GitHub Actions, vraie pile Supabase).

```bash
npm run test:db                         # tout : stub → migrations → seed → chaque fichier pgTAP
node supabase/tests/harness/run.mjs 020 # un seul fichier (filtre sur le nom)
node supabase/tests/harness/run.mjs --verbose        # toute la sortie TAP + chaque migration chargée
node supabase/tests/harness/run.mjs --no-seed        # sans supabase/seed.sql
npm run test:rls                        # tests Node de l'app v1 (rls.test.mjs), sur la même base
```

Code de sortie 1 au moindre test en échec, plan non respecté (`select plan(n)` ≠ nombre de tests) ou
erreur SQL dans un fichier ; 2 si la base ne se charge pas.

## Fichiers

| Fichier | Rôle |
|---|---|
| `stub.sql` | l'environnement Supabase (rôles, `auth`, `storage`, `realtime`, `extensions`, stubs `cron` / `net` / `vault`, privilèges par défaut) |
| `lib.mjs` | `bootDatabase()` : stub → migrations (ordre alphabétique) → `seed.sql` ; analyse TAP |
| `run.mjs` | exécute les fichiers de `supabase/tests/database/` et résume |

## Écrire un test pgTAP portable

- Un fichier = `begin; select plan(n); … select * from finish(); rollback;`. Tout ce qu'il crée est annulé.
- Pas de fichier d'aides partagé (le CLI exécuterait chaque `*.sql` comme un test) : chaque fichier crée
  son schéma `tests` au début (annulé par le `rollback`), avec `tests.as_user(uuid)` =
  `set_config('request.jwt.claim.sub', …)` + `set_config('role', 'authenticated', true)`, et `reset role` pour
  revenir à `postgres`.
- Les tests ne doivent **pas** dépendre de `seed.sql` (la CI l'applique seulement si `[db.seed]` est activé dans
  `config.toml`) : ils créent leurs utilisateurs dans `auth.users` (`insert into auth.users (id, email)`).
- Pour tester `sync_pull` (fenêtre de stabilité de 10 s), vieillir les lignes avec le trigger `*_touch`
  désactivé (voir `tests.age()` dans `020_sync_api.sql`) ; jamais de `pg_sleep`.

## Écarts avec une vraie pile Supabase (à connaître)

| Sujet | Vraie pile | Harnais |
|---|---|---|
| `postgres` | rôle non super-utilisateur, propriétaire du schéma `public` | **super-utilisateur** : un test ne détecte donc pas un droit manquant à `postgres` (la CI, si) |
| `pg_cron`, `pg_net`, `supabase_vault` | extensions réelles | **stubs** (`cron.schedule/unschedule`, `net.http_post` qui journalise dans `net._http_calls`, `vault.create_secret`/`decrypted_secrets`) ; `run.mjs` retire des migrations les `create extension` correspondants. Aucune exécution réelle de job ni requête HTTP |
| `storage` | schéma complet géré par le service Storage | `storage.buckets` / `storage.objects` (RLS active), `foldername/filename/extension`, déclencheur qui **refuse** `delete from storage.objects` en SQL (comme le vrai : « Direct deletion … not allowed ») ; pas de métadonnées calculées (un test écrit `metadata = '{"size": n}'` à la main), pas de contrôle de taille / de type MIME de bucket |
| `realtime` | partitions, authentification Broadcast | `realtime.messages` non partitionnée (RLS active), `realtime.topic()` lit le réglage `realtime.topic` ; **aucune diffusion** : seules les politiques RLS sont testables |
| `auth` | GoTrue | `auth.users` / `auth.identities` aux colonnes principales, `auth.uid()/role()/email()/jwt()` lisant `request.jwt.claim.*` ou `request.jwt.claims` ; pas de mots de passe vérifiés, pas de déclencheurs GoTrue |
| privilèges par défaut | `anon`, `authenticated`, `service_role` reçoivent **tout** sur les nouveaux objets de `public` | idem (stub) : un `revoke` oublié dans une migration fait échouer un test. Si Supabase retire ce comportement par défaut, les `grant` explicites des migrations suffisent (ils sont écrits pour) |
| PostGIS | 3.3+ | 3.7 : les tests comparent le WKT avec une précision explicite pour rester stables |
| Performances | réelles | WASM monothread : les temps ne sont **pas** représentatifs ; `EXPLAIN` utilisable pour vérifier l'usage d'un index, pas pour mesurer |
| `search_path` | `"$user", public, extensions` pour les rôles API | posé au niveau de la session du harnais ; les migrations qualifient tous leurs noms (`set search_path = ''`) |
| `supabase db lint` | plpgsql_check | **absent** (lancé en CI seulement) |
| `supabase gen types` | exige Docker | remplacé par `packages/db-types/scripts/gen-types.mjs` (introspection de cette même base) ; la CI compare le résultat |
