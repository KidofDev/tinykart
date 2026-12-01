# Sécurité du backend Supabase — audit Phase 6

Audit du 2026-12-01 (architect), branche `backend`, sur les 13 migrations de `supabase/migrations/`,
les Edge Functions `supabase/functions/**`, `supabase/config.toml`, les workflows `.github/workflows/*`
et, côté app, la gestion des clés et des sessions (`app/src/services/auth`, `app/src/services/sync`).
`npm run test:db` : **11 fichiers, 493 tests pgTAP, 0 échec** (harnais PGlite ; en CI, `supabase test db`).
Revalidation du même jour (passe 2) : **13 fichiers, 579 tests, 0 échec** — voir §12 à §14 et le
**Verdict final** en fin de document. Les §1 à §11 décrivent l'état de la passe 1.

Rappel du modèle : l'app n'a que l'URL et la **clé publishable** (`EXPO_PUBLIC_*`) ; tout accès passe
par PostgREST (schéma `public` seulement, `api.schemas = ["public"]`), Storage, Realtime ou les Edge
Functions. La clé secrète n'existe que dans les Edge Functions (`supabaseAdmin`) et dans Vault (cron).

---

## 1. Tables

Légende : **S/I/U/D** = select/insert/update/delete ; « RPC » = écriture uniquement par fonction.
Toutes les tables ci-dessous ont la **RLS activée**. `anon` : `revoke all` sur chaque table publique
(001, 141700:445, 141800:58, 154000:114, 172000:42, 173000:53). `truncate/references/trigger` retirés
aux clients (141700:447).

| Table | RLS | authenticated | anon | service_role | Remarques |
|---|---|---|---|---|---|
| `profiles` | oui | S/U de sa ligne ; I/U **par colonnes** (`first_name, level, kart_type, category, units, updated_at, language`) ; pas de D | rien | tout | `username`, `is_public`, `avatar_path` seulement par RPC security definer. Aucune lecture croisée. |
| `tracks` | oui | S/I/U de ses lignes ; pas de D (tombes) | rien | tout | quota 200 vivants ; `data` ≤ 256 Ko |
| `sessions` | oui | S de ses lignes ; I/U **par colonnes** (pas de `trace_*` ni dérivées) ; pas de D | rien | tout | quota 5 000 ; `fixes_gz`/`imu_gz` (v1) ≤ 20 M caractères chacun → voir S1 |
| `laps` | oui | S/I/U/D de ses lignes | rien | tout | FK (user_id, session_id) ; `n` 1..1000 ; `data` ≤ 4 Ko |
| `setups` | oui | S/I/U/D de ses lignes | rien | tout | une par session |
| `karts` | oui | S/I/U ; pas de D | rien | tout | quota 100 |
| `devices` | oui | S/I/U ; pas de D | rien | tout | quota 10 ; contient le numéro de série |
| `setup_presets` | oui | S/I/U ; pas de D | rien | tout | quota 200 |
| `public_tracks` | oui | S des circuits `public`/`verified`, **par colonnes** (jamais `created_by`, `source_track_id` ; `select=*` refusé) ; aucune écriture | rien | tout | écrit par `publish_track` |
| `friendships` | oui | S des lignes où je suis, sauf blocage posé par l'autre ; écriture RPC | rien | tout | voir S2 |
| `lap_verifications` | oui | S de ses lignes ; aucune écriture | rien | tout | écrit par `record_verifications` (service_role) |
| `live_sessions` | oui | S si propriétaire ou membre ; écriture RPC | rien | tout | code 6 car. |
| `live_session_members` | oui | S de sa ligne, ou toutes si propriétaire ; écriture RPC | rien | tout | |
| `private.rate_limits` | oui | aucun droit | aucun | droits par défaut | schéma non exposé |
| `private.storage_deletions` | oui | aucun | aucun | id. | file de `storage-gc` |
| `private.usage_snapshots` | oui | aucun | aucun | id. | totaux uniquement |
| `private.leaderboard_best` | oui | aucun | aucun | id. | lu par `get_leaderboard` |

Schéma `private` : `usage` à `authenticated`/`service_role` (nécessaire aux fonctions invoker et aux
politiques), aucun droit sur ses tables ni séquences (141600:342, 525-526), `execute` révoqué par
défaut puis accordé fonction par fonction.

## 2. Buckets Storage (`20261201170000_storage_buckets.sql`)

| Bucket | Public | Limites | S | I | U | D |
|---|---|---|---|---|---|---|
| `traces` | non | 5 Mo, `application/octet-stream` | dossier `<uid>/` | dossier propre, nom `^uuid/uuid\.ckt$`, session vivante à moi, quota 100 Mo | dossier propre, même nom, session vivante — **sans quota** (S4) | dossier propre |
| `avatars` | **oui** (URL publique) | 512 Ko, webp/jpeg/png | liste de son dossier seulement | dossier propre, nom `^uuid/uuid\.(webp\|jpg\|png)$` — **sans limite de nombre** (S5) | id. | dossier propre |

Les regex de nom interdisent `..`, sous-dossiers et autre `user_id` : pas de traversée de chemin.
`attach_trace` et `set_avatar` reconstruisent/valident le chemin à partir de `auth.uid()`.
`storage-gc` revalide chaque chemin (`PATH_RE`) avant suppression par l'API Storage ; aucune
suppression SQL dans `storage.objects`.

## 3. Fonctions

Toutes les fonctions des migrations ont `set search_path = ''` et des noms **entièrement qualifiés**
(vérifié fonction par fonction). Le SQL dynamique (`enforce_quota`, `purge_tombstones`, `sync_pull`)
n'utilise que `%I` sur des noms de table/schéma internes et des paramètres liés (`using $1…`) :
**aucune injection possible**. Exposées par PostgREST = celles de `public` ; `execute` révoqué à
`public, anon` (et accordé à `authenticated` ou `service_role` seulement).

### 3.1 Security definer exposées aux clients (`authenticated`)

| Fonction | `auth.uid()` vérifié | Contrôle du propriétaire | Remarques |
|---|---|---|---|
| `delete_my_account()` | oui | ne supprime que `auth.uid()` | met les fichiers en file |
| `attach_trace(...)` | oui | session `user_id = uid` ; chemin `uid/<session>.ckt` imposé | taille comparée aux métadonnées |
| `publish_track(text)` | oui | `tracks.user_id = uid` | 5/jour ; copie **tout** `data` (S8) |
| `set_username`, `set_profile_visibility`, `set_avatar` | oui | `where id = uid` ; avatar : regex `^uid/` + objet existant | 10 pseudos/jour |
| `request_friend`, `respond_friend_request`, `remove_friend`, `unblock_user` | oui | paire contenant uid | 20 demandes/jour |
| `block_user(uuid)` | oui | paire contenant uid | **écrase le blocage posé par l'autre** (S2) ; oracle d'existence d'un uuid |
| `list_friends`, `search_public_profiles` | oui | lecture limitée pseudo + avatar | recherche 60/min ; `avatar_path` contient l'uid (S7) |
| `get_leaderboard`, `get_rental_kart_ranking` | oui | renvoient pseudo/temps ; agrégat k ≥ 3 | `driven_at` à la ms (S6) |
| `create_live_session`, `join_live_session`, `leave_live_session`, `end_live_session`, `kick_live_member` | oui | propriétaire / membre = uid | création 10/jour ; 10 échecs de code/heure |

Invoker (RLS appliquée) : `sync_push`, `sync_pull`, `sync_upsert`, `nearest_tracks`,
`private.apply_change`.

### 3.2 Réservées à `service_role` (jamais `anon`/`authenticated`, testé)

`api_hit_rate_limit`, `gc_claim_deletions`, `gc_ack_deletions`, `gc_enqueue_orphans`,
`record_verifications` (wrapper invoker → `private.record_verifications`).
Internes à aucun rôle client : `purge_tombstones`, `housekeeping`, `call_edge_function`,
`rebuild_leaderboard`, `expire_live_sessions`, fonctions de trigger. `private.hit_rate_limit`,
`is_stand_*`, `can_access_stand`, `session_accepts_trace`, `trace_quota_ok` sont security definer,
accordées à `authenticated` mais **non exposées** (schéma `private`) et bornées à `auth.uid()`.
`public.handle_new_user()` (trigger) n'est pas appelable en RPC (type `trigger`).

## 4. Realtime

- Politiques `realtime.messages` (`20261201174000`) : `select` et `insert` pour `authenticated`
  seulement, extensions `broadcast`/`presence`, topic `stand:<uuid>` d'une session **ouverte, non
  expirée**, appelant propriétaire ou membre (`private.can_access_stand`). Aucune politique `anon`.
- Accès public : à **désactiver à la main** sur le projet hébergé (« Allow public access »,
  `docs/BACKEND_SETUP.md` étape 10) ; non vérifiable par la CI.
- Rien n'est stocké : positions et messages transitent seulement.
- Limites : la RLS ne distingue pas pilote et stand (tout membre peut émettre, l'app filtre par
  `SENDERS`, STAND.md:21) ; droits mis en cache à la connexion, réévalués au rafraîchissement du
  jeton (`jwt_expiry = 900`) : un membre exclu ou bloqué peut écouter **jusqu'à 15 min**.

## 5. Edge Functions

| Fonction | Exposition | Authentification | Limite | Entrées |
|---|---|---|---|---|
| `delete-account` | POST, CORS liste exacte | `verify_jwt=false` + `createSupabaseContext({auth:'user'})` | 5/h | zod strict `{confirm:true}` |
| `export-data` | POST | id. | 3/h | zod strict ; liens signés 15 min, seulement `uid/` |
| `verify-lap` | POST | id. | 20/h | `sessionId` ≤ 64 ; tout relu côté serveur, empreinte SHA-256 vérifiée |
| `storage-gc` | POST, sans CORS | `auth:'secret'` (clé secrète, Vault) | cron | zod strict |

- `verify_jwt=false` est compensé dans le code (`_shared/runtime.ts`) ; uid revalidé comme UUID.
- Clé secrète : uniquement via `ctx.supabaseAdmin`, **chaque requête admin filtre par `userId`**
  (vérifié dans les 4 handlers).
- Erreurs : JSON `{error:{code,message}}`, 500 sans détail (journalisé), aucune trace SQL renvoyée.
- Corps JSON ≤ 256 Ko (en-tête et taille réelle) ; limiteur « fail closed ».
- CORS : `ALLOWED_ORIGINS` (liste exacte, vide = aucune origine navigateur), `Vary: Origin`.

## 6. Cron et Vault

Jobs (`20261201171000`, `20261201175000`) : purge des tombes (30 j), storage-gc (horaire + orphelins),
entretien, classement, expiration du stand. Les commandes `cron.job` ne contiennent **aucun secret** :
`private.call_edge_function` lit `project_url` et `cron_secret_key` dans `vault.decrypted_secrets` au
moment de l'appel. Fonction non exécutable par les rôles clients ni par `service_role`.
Résiduel : la clé transite dans la file `net.http_request_queue` le temps de l'appel (schéma `net`
non exposé).

## 7. CI/CD

- `backend.yml` : `permissions: contents: read`, gitleaks sur tout push/PR, aucun secret utilisé
  (les PR de forks ne voient rien).
- Staging : automatique sur `main`, environnement `staging`, refus si ref = production.
- Production : **manuelle** (`workflow_dispatch`), branche `main` imposée, saisie du ref, environnement
  `production` (relecture à configurer), jamais de `db reset`, `db push` sans seed.
- Sauvegarde : dump quotidien chiffré `age` (clé publique seule), artefact 30 jours.
- Points faibles (S9) : l'environnement `production-backup` (sans relecture) porte
  `PRODUCTION_DB_PASSWORD` (rôle `postgres`) et `SUPABASE_ACCESS_TOKEN` ; ce jeton personnel vaut pour
  **tout le compte** Supabase, et le même nom est utilisé dans `staging` (automatique). Actions
  référencées par tag majeur et non par SHA.

## 8. Clés et sessions côté app

- Seules `EXPO_PUBLIC_SUPABASE_URL` et la clé publishable (repli sur l'ancienne clé `anon`) ; aucune
  clé secrète dans `app/` (`.env.example`, `eas.json` vérifiés ; gitleaks en CI).
- Jetons dans `expo-secure-store` (découpés, `AFTER_FIRST_UNLOCK`), `persistSession`,
  `autoRefreshToken`, `detectSessionInUrl:false`, rotation des refresh tokens (`config.toml`).
- Apple : nonce haché vérifié ; Google : `skip_nonce_check = true` (config.toml:131, limite du SDK iOS).
- Déconnexion `scope:'local'` (révoque la session courante) ; suppression via `delete_my_account`.
- Aucune autorisation ne repose sur `user_metadata` (grep : seul `app_metadata.providers` est lu,
  pour l'affichage/l'export). Pas d'élévation possible par les métadonnées.
- `secure_password_change = false` (config.toml:84) : un jeton volé suffit pour changer le mot de passe (S10).

## 9. Données personnelles

| Donnée | Où | Qui y accède | Conservation |
|---|---|---|---|
| E-mail, haché du mot de passe, identités Google/Apple (sub, e-mail, nom complet et photo Google / nom Apple dans `raw_user_meta_data`), dates de connexion | `auth.users`, `auth.identities` | l'utilisateur (export partiel), service_role | jusqu'à suppression du compte |
| Adresse IP, user-agent | `auth.sessions`, `auth.audit_log_entries`, journaux Supabase | service_role / tableau de bord | sessions : jusqu'à déconnexion ; journaux selon le plan |
| Prénom, niveau, type de kart, catégorie, unités, langue | `profiles` | l'utilisateur seul | compte |
| Pseudo, profil public, photo | `profiles`, bucket `avatars` (public par URL) | utilisateurs connectés si public ou ami ; URL de la photo devinable par personne (uuid aléatoire) | compte ; anciens avatars ≤ 24 h + file |
| Positions GPS 25 Hz et IMU (où et quand on roule) | bucket `traces` (CKT1) ; v1 : `sessions.fixes_gz/imu_gz` | l'utilisateur ; `verify-lap` (service_role) | compte ; tombe → fichier en file, ligne purgée à 30 j |
| Sessions (date/heure, temps, réglages, notes libres, météo), tours, préréglages, karts (n° de location) | `sessions`, `laps`, `setups`, `setup_presets`, `karts` | l'utilisateur | compte ; tombes 30 j |
| Circuits personnels (géométrie, ville, pays) | `tracks` ; copie publique dans `public_tracks` (auteur masqué, `created_by` → NULL à la suppression) | l'utilisateur ; catalogue : tous les connectés | compte ; catalogue : sans limite |
| Boîtier : numéro de série, nom, firmware, dernière connexion | `devices` | l'utilisateur | compte |
| Tours vérifiés (temps, date, type de kart, n° de location) | `lap_verifications`, `private.leaderboard_best` | l'utilisateur ; pseudo + temps + date dans les classements | compte ; rejetés 90 j |
| Graphe social, blocages | `friendships` | les deux personnes (sauf blocage) | compte |
| Sessions en direct, membres, nom du circuit | `live_*` ; positions en transit Realtime (non stockées) | propriétaire et membres | 7 j après la fin |
| Compteurs de limites | `private.rate_limits` | service_role | 2 j |
| Sauvegardes (tout sauf fichiers Storage) | artefacts GitHub chiffrés (+ S3 facultatif) | détenteur de la clé `age` | 30 j (à mentionner dans la politique de confidentialité) |

## 10. Couverture des tests pgTAP

Couvert (B lit/insère/modifie/supprime chez A, et anon) : `profiles`, `tracks`, `karts`, `sessions`,
`laps`, `setups` (001), `public_tracks` (030), `traces`/`avatars` lecture, écriture et update croisés +
anon (050), `friendships` (070), `lap_verifications` lecture/insertion + anon via RPC (080),
`live_*` lecture croisée, insertion directe, anon (090), `realtime.messages` (100),
`private.leaderboard_best` illisible (080).

**Trous exacts :**
1. `devices` et `setup_presets` : aucun test direct « B ne lit / n'insère / ne modifie pas chez A »,
   ni « anon ne lit pas » (seul `sync_pull` est testé en isolation, 020:364-367).
2. Storage : « B ne supprime pas le fichier de A » non testable dans le harnais (le stub refuse tout
   `delete`) → à couvrir dans `supabase/tests/e2e` contre la vraie pile.
3. `private.rate_limits`, `private.storage_deletions`, `private.usage_snapshots` : aucun test
   « authenticated/anon ne lisent pas ».
4. `lap_verifications`, `friendships`, `live_sessions`, `live_session_members` : pas de test
   `update`/`delete` direct refusé (seuls select et insert).
5. Anon : pas de test sur `devices`, `setup_presets`, `lap_verifications` (table), `live_session_members`.
6. Scénarios de faille absents : blocage écrasé puis levé (S2), résurrection de tombe hors quota (S3),
   remplacement de trace hors quota (S4), nombre d'avatars (S5).

## 11. Limites connues (acceptées, à documenter côté produit)

- **Traces fabriquées** : `verify-lap` recalcule les temps depuis la trace envoyée par le client ; une
  trace GPS forgée de bout en bout passe. `started_at` (donc le mois du classement) vient du client.
- **Cache des droits Realtime** : exclusion/blocage effectifs au plus tard au rafraîchissement du
  jeton (15 min).
- **Pas de sauvegarde sur Free** : seul le dump GitHub ; les fichiers Storage (traces, avatars) ne
  sont pas sauvegardés.
- Quotas vérifiés sans verrou : deux insertions concurrentes peuvent dépasser d'une ligne / d'un
  fichier.
- Harnais : `postgres` y est super-utilisateur ; Storage et Realtime simulés.

---

## Verdict de la passe 1 (historique) : À CORRIGER

Le socle est sain : RLS partout, `anon` sans accès, privilèges par colonnes, `search_path = ''`, aucun
SQL injectable, clé secrète confinée, cron sans secret en clair. Mais trois failles permettent à
**un seul compte** de remplir la base ou de contourner un blocage.

### BLOQUANT

| # | Fichier:ligne | Propriétaire | Faille | Correction |
|---|---|---|---|---|
| S1 | `supabase/migrations/20261201141700_v2_sync_tables.sql:303-308` (droits colonnes `fixes_gz`, `imu_gz`) ; `20261130000000_init.sql:50-51` (≤ 20 M car.) ; `20261201141900_v2_sync_api.sql:63-64` (`sync_upsert` v1 sans taille) | db | Saturation de la base (500 Mo sur Free) : 25 sessions v1 de 20 Mo, sans limite de débit, par PostgREST ou `sync_upsert`. Service entier en lecture seule. | Nouvelle migration : contrainte `fixes_gz`/`imu_gz` ≤ 2 M caractères (`not valid`) ; retirer `fixes_gz, imu_gz` des `grant insert/update` directs ; quota d'octets v1 par utilisateur dans `apply_change` (ex. 50 Mo, somme `octet_length`) ou `hit_rate_limit('sync_upsert_blob', …)` ; test pgTAP. |
| S2 | `20261201173000_v2_stand.sql:237-240` (et `20261201154000_v2_social.sql:217-220`) | db | `block_user` fait `on conflict do update set blocked_by = uid` : la personne bloquée (qui connaît l'uuid, cf. S7) bloque à son tour puis `unblock_user` → **le blocage de la victime disparaît** ; elle réapparaît (demandes d'ami, classements, stand). | `on conflict (user_low, user_high) do update set … where friendships.status <> 'blocked'` (le premier blocage tient ; le second ne fait rien) ; test « B bloque A, A bloque puis débloque B → le blocage de B tient ». |
| S3 | `20261201141700_v2_sync_tables.sql:38-60, 115, 170, 286, 383, 426` | db | Quota contourné : `enforce_quota` n'agit qu'à l'INSERT et laisse passer les tombes ; insérer N tombes puis les « ressusciter » par update (`deleted_at = null`) → lignes vivantes illimitées (aggrave S1 et S4). | Déclencher le quota `before insert or update` et compter aussi quand `old.deleted_at is not null and new.deleted_at is null` ; plafonner le nombre total de lignes (tombes comprises, ex. 2× le quota) ; tests. |

### IMPORTANT

| # | Fichier:ligne | Propriétaire | Faille | Correction |
|---|---|---|---|---|
| S4 | `20261201170000_storage_buckets.sql:62-69` | api | Politique `traces: update own` sans `trace_quota_ok()` : petits fichiers puis remplacement à 5 Mo → 5 000 × 5 Mo. | Ajouter `and private.trace_quota_ok()` au `with check` de l'update ; test pgTAP. |
| S5 | `20261201170000_storage_buckets.sql:80-85` | api | Avatars en nombre illimité dans un bucket **public** (512 Ko chacun, purgés après 24 h) : stockage saturé, hébergement de contenu. | Fonction `private.avatar_slots_ok()` (≤ 3 objets dans `uid/`) dans la politique d'insertion ; tests. |
| S16 | `supabase/functions/_shared/account-data.ts:25` | api | `setups` trié par `id`, colonne inexistante → `export-data` répond 502 pour **tous** (droit à la portabilité cassé ; les tests Deno simulent la base). | `orderBy: ['session_id']` ; ajouter un appel `export-data` au test e2e. |
| S9 | `.github/workflows/backup.yml:30-34`, `monitor.yml:30`, `deploy-staging.yml:33` | ops | L'environnement `production-backup` (sans relecture) détient le mot de passe `postgres` de production et un jeton Supabase valable pour tout le compte ; tout workflow d'une branche peut s'en servir et contourner la relecture de `production`. | Restreindre `production-backup`, `production` et `staging` à la branche `main` (deployment branches) ; dump avec un rôle en lecture seule (`pg_read_all_data`) via `PRODUCTION_DB_URL`, sans `SUPABASE_ACCESS_TOKEN` ; jeton distinct (autre organisation) pour staging. |
| S10 | `supabase/config.toml:84` | ops | `secure_password_change = false` : un jeton de session volé permet de changer le mot de passe et de prendre le compte. | `secure_password_change = true` (réauthentification par code e-mail) ; adapter l'écran client. |

### MINEUR

| # | Fichier:ligne | Propriétaire | Correction |
|---|---|---|---|
| S6 | `20261201172000_v2_leaderboards.sql:297` | db | `driven_at` à la milliseconde révèle où et quand roule un pilote public : renvoyer la date seule (`driven_at::date`). |
| S7 | `20261201154000_v2_social.sql:214, 250, 282` | db | `avatar_path` (`<uid>/…`) divulgue l'uid aux autres ; `block_user` sert d'oracle d'existence. Renvoyer une URL sans uid (ou un identifiant opaque) et `block_user` silencieux pour un uuid inconnu. |
| S8 | `20261201141800_v2_tracks_catalog.sql:145-152` | db | `publish_track` publie tout `tracks.data` (≤ 256 Ko, clés libres) : ne copier qu'une liste blanche de clés du `Track`. |
| S11 | `supabase/functions/_shared/account-data.ts:33` ; `export-data/handler.ts:162-168` | api | L'export révèle les blocages posés par l'autre (filtrer `status <> 'blocked' or blocked_by = uid`) et omet `user_metadata` (nom Google/Apple), `public_tracks.created_by`, `rate_limits`. |
| S12 | `20261201174000_realtime_stand.sql:293-297` | api | Tout membre peut émettre : restreindre l'`insert` broadcast du canal au propriétaire pour les événements de télémétrie si le protocole le permet ; sinon garder `SENDERS` côté app (documenté). |
| S13 | `supabase/tests/database/*` | db | Combler les trous §10 (1, 3, 4, 5) ; Storage `delete` croisé dans `supabase/tests/e2e`. |
| S14 | `.github/workflows/*.yml` | ops | Épingler les actions tierces par SHA (`gitleaks-action`, `setup-cli`, `setup-deno`). |
| S15 | `20261201170000_storage_buckets.sql:167` ; `storage-gc/handler.ts:315-316` | api | Interdire un nom commençant par `.` dans les regex d'orphelins / `PATH_RE` (défense en profondeur). |

Après correction de S1-S5, S9, S10, S16 et ajout des tests associés : nouvelle passe architect.

---

# Passe 2 — revalidation (2026-12-01, architect)

`npm run test:db` : **13 fichiers, 579 tests, 0 échec** (dont `051_storage_hardening.sql`,
`110_security.sql` : 75 tests). CI GitHub réelle : `supabase start` OK, e2e `flow.test.mjs` VERT
(Storage croisé, export). Lint SQL CI : en cours de correction au moment de la passe.
Abréviations : `SF` = `supabase/migrations/20261201180000_security_fixes.sql`,
`SH` = `supabase/migrations/20261201180100_storage_hardening.sql`, `T110` = `supabase/tests/database/110_security.sql`,
`T051` = `supabase/tests/database/051_storage_hardening.sql`, `E2E` = `supabase/tests/e2e/flow.test.mjs`.

## 12. Suivi des corrections S1-S16

| # | État | Correction (fichier:ligne) | Test qui la couvre |
|---|---|---|---|
| S1 | **Corrigé** | `SF:15-16` (≤ 2 M car., `not valid`) ; `SF:20` (droits colonne retirés) ; `SF:24-48` `private.set_legacy_blobs` (auth.uid, 40 Mo/utilisateur) ; `SF:128` (seul chemin d'écriture, via `apply_change`) | `T110:97-125` |
| S2 | **Corrigé** | `SF:291-311` (`on conflict … where status <> 'blocked'`, `SF:306`) | `T110:127-162` (blocage tenu, bloqueur conservé) |
| S3 | **Corrigé** | `SF:227-270` `enforce_quota` (insert + résurrection, total ≤ 2 × quota) ; `SF:272-285` triggers `before insert or update` | `T110:164-190` (update, `sync_upsert`, 201e ligne) |
| S4 | **Corrigé** | `SH:10` `trace_quota_ok(name)` (quota net) ; `SH:49-56` politique update | `T051:30-46` |
| S5 | **Corrigé** | `SH:22` `avatar_slots_ok()` (≤ 3) ; `SH:59-64` | `T051:60` et suivantes |
| S6 | **Corrigé** | `SF:371` (`driven_at` arrondi au jour, Europe/Paris) | `080_leaderboards.sql:116` |
| S7 | **Accepté** (lead, `.team/DECISIONS.md:242`) | oracle `block_user` fermé `SF:299-301` (silencieux) ; uid dans `avatar_path` conservé | `T110:131` (appel sans effet) |
| S8 | **Corrigé** | `SF:381-448` (`clean_public_track`, liste blanche) | `T110:192-217` |
| S9 | **Corrigé (code) / à constater (réglages)** | `.github/workflows/backup.yml:30-34` (rôle `backup_ro`, `PRODUCTION_DB_URL`, plus de jeton Supabase) ; `docs/BACKEND_SETUP.md:28-54` (branches `main` seules, rôle lecture seule) | non automatisable : réglages d'environnements GitHub |
| S10 | **Corrigé** | `supabase/config.toml:84` (`true`) ; `app/src/features/auth/AccountScreens.tsx:107-121` (`reauthenticate()`) | tests client de l'écran |
| S11 | **Corrigé** (reste mineur) | `SF:454-463` `export_friendships` ; `supabase/functions/export-data/handler.ts:160-215` (identités, `user_metadata` filtré) | `T110:219-238` ; `export-data/handler.test.ts` |
| S12 | **Accepté** (documenté `docs/backend/STAND.md:23`) | côté app : `SENDERS` + `decode` strict (`packages/stand-protocol/src/index.ts:89, 188`) | `app/src/services/stand/__tests__` |
| S13 | **Corrigé** | `T110:39-96` (devices, presets, `private.*`, update/delete directs, anon) | `E2E:369-427` (Storage `remove` croisé `:390`, `:405`) |
| S14 | **Corrigé** | SHA : `gitleaks-action`, `setup-cli`, `setup-deno` (`backend.yml:69, 87, 136, 168, 199`, `backup.yml:51`, `deploy-*.yml`) ; `actions/*` (GitHub) restent en tag majeur — accepté | revue des workflows |
| S15 | **Corrigé** | `SH:86` ; `supabase/functions/storage-gc/handler.ts:19-20` (1er caractère sans `.`) | `T051:49-58` ; tests Deno |
| S16 | **Corrigé** | `supabase/functions/_shared/account-data.ts:30` (`orderBy: ['session_id']`) | `E2E:532-536` (vrai appel `export-data`) |

Vérifié en plus : `set_legacy_blobs` est security definer mais dans `private` (non exposé), borné à
`auth.uid()`, révoqué à `anon` ; `export_friendships` réservé à `service_role`.

## 13. Application (client) — stand, cloud, sync, auth

| Point | Constat | Verdict |
|---|---|---|
| Clés | URL + clé publishable seulement (`app/src/services/auth/client.ts:3`) ; aucune clé secrète dans `services/{auth,cloud,sync,stand}` | OK |
| Session | `expo-secure-store` découpé, `AFTER_FIRST_UNLOCK` (`client.ts:48-52`), `detectSessionInUrl:false` (`client.ts:56`) ; aucun jeton journalisé (aucun `console.*` dans ces dossiers) | OK |
| Code du stand | serveur : 6 car. sur 32 symboles = 30 bits (octets 0-5 de l'uuid v4, tous aléatoires ; `% 32` sans biais) `20261201173000_v2_stand.sql:89-101` ; unique parmi les sessions ouvertes ; expiration 12 h (`:18`) ; 10 échecs/h/compte ; compte requis | OK (force brute irréaliste) |
| Révocation | `end` à l'arrêt du partage (`stand/sharing.ts:105-113`), `kick`, `leave` (`cloud/api.ts:325-332`) ; effet Realtime ≤ 15 min (limite §11) | OK |
| Lien `chronokart://stand/join?code=` | `app/src/app/stand/join.tsx:7-10` : `normalizeCode` puis RPC ; format validé côté serveur | OK |
| Messages Realtime reçus | filtrés par rôle (`guest.ts:105`, `pilot.ts:109`), `Object.hasOwn` (pas de prototype), `decode` strict (clés exactes, bornes, texte ≤ 20 car., commandes en liste fermée) ; aucun WebView/HTML | OK |
| Données envoyées | `state`/`lap` = temps et secteurs ; **aucune position GPS** ; présence `{role}` seulement | OK |
| Sync / Storage | chemin `uid/<session>.ckt` construit depuis la session (`sync/backend.ts:134-137`) ; tout par RPC invoker | OK |
| **A1 — liens d'authentification** | `app/src/services/auth/supabase.ts:236-259` `handleDeepLink` accepte `chronokart://account/…` avec `access_token`+`refresh_token` (`setSession`) ou `token_hash` **sans vérifier qu'une demande est en attente sur cet appareil** ni confirmer si un compte est déjà ouvert. Un lien piégé connecte la victime au compte de l'attaquant (« login CSRF ») : ses sessions et traces GPS partent ensuite chez lui. Le schéma personnalisé peut aussi être revendiqué par une autre appli Android. | **IMPORTANT** |
| A2 — usurpation dans le canal | un membre peut émettre `state`/`lap` (Broadcast ne porte pas l'émetteur) : un invité malveillant peut afficher de faux temps aux autres invités | MINEUR (S12 accepté) |

Correction A1 (client) : supprimer la branche `access_token/refresh_token` ; `flowType: 'pkce'` (le
`code` n'est échangeable qu'avec le vérificateur stocké sur l'appareil demandeur) ; n'accepter
`token_hash` que si une demande est en attente sur l'appareil (`pendingEmail` / reset demandé) ; si
un autre compte est connecté, demander confirmation en affichant l'e-mail cible ; à terme, liens
vérifiés (App Links / Universal Links) plutôt que `chronokart://`. Tests associés.

## 14. Verdict final : VALIDÉ

Backend : **aucun BLOQUANT ni IMPORTANT restant** ; S1-S16 corrigés ou acceptés, avec tests.
A1 et C1 fermés par la relecture ciblée du 2026-12-01 (§15).

| Gravité | # | Propriétaire | Reste à faire |
|---|---|---|---|
| ~~IMPORTANT~~ | A1 | client | **Corrigé** (§15). |
| ~~IMPORTANT~~ | C1 | ops / api | **Corrigé dans le code** (§15) ; le lead consigne le run CI vert du job lint avant la mise en production. |
| MINEUR | A1-r | client | À terme : liens vérifiés (App Links / Universal Links) au lieu de `chronokart://` ; l'alerte de confirmation montre le compte ouvert, pas le compte cible (le `code` PKCE ne le porte pas) : acceptable. |
| MINEUR | S9-r | ops / lead | Constater dans GitHub : *Deployment branches* = `main` pour `staging`, `production`, `production-backup` ; relecture sur `production` ; rôle `backup_ro` créé ; jeton staging distinct. |
| MINEUR | R1 | lead | Désactiver « Allow public access » Realtime sur le projet hébergé (`docs/BACKEND_SETUP.md` étape 10). |
| MINEUR | A2 / S12 | client | Garder le filtrage `SENDERS` ; signaler « non vérifié » si plusieurs appareils `driver` sont présents (présence `role`). |
| MINEUR | S11-r | api | Export : ajouter les circuits publiés par l'utilisateur (`public_tracks` où `created_by = uid`). |

Mise en production du backend : **autorisée** dès que le lead a constaté le job « lint SQL » vert
sur la CI GitHub (aucune nouvelle relecture architect nécessaire). Les MINEURS ne bloquent pas.

## 15. Relecture ciblée A1 / C1 (2026-12-01, architect)

**A1 — liens d'authentification : CORRIGÉ.**
- `app/src/services/auth/client.ts:56-59` : `detectSessionInUrl: false`, `flowType: 'pkce'`.
- `app/src/services/auth/supabase.ts` `handleDeepLink` : schéma `chronokart://account/` seul ;
  seul `code` est échangé (`exchangeCodeForSession`) ; `access_token` / `refresh_token` /
  `token_hash` ignorés ; plus aucun appel `setSession` ni `verifyOtp` dans `app/src` (grep).
  Un `code` étranger échoue faute de vérificateur PKCE local (`linkInvalid`, aucune session).
- Compte ouvert + aucune demande locale (`expectingLink`) : retour `confirm`, lien gardé en
  attente, appliqué uniquement par `confirmPendingLink` (alerte « Se connecter avec ce lien ? »
  dans `features/auth/useAccountBoot.ts`), abandonné par `dismissPendingLink`. L'indicateur est en
  mémoire et consommé à l'usage : après redémarrage, confirmation redemandée (sûr par défaut).
- Tests `services/auth/__tests__/auth.test.ts` (jetons refusés, code sans vérificateur refusé,
  confirmation / annulation, pas de confirmation pour une demande locale) et
  `features/auth/__tests__/link-confirm.test.ts`. Modèles d'e-mail : `{{ .ConfirmationURL }}`
  seulement, compatibles PKCE.

**C1 — lint SQL : CORRIGÉ dans le code.**
- `supabase/migrations/20261201181000_purge_tombstones_static.sql` : `create or replace` de même
  signature (`int default 30`, `jsonb`) → droits d'origine conservés (révocations de
  `20261201171000_cron_jobs.sql`), toujours `security definer set search_path = ''`, garde
  `p_days >= 7` (22023), cinq `delete` statiques sur des tables qualifiées `public.` (plus de SQL
  dynamique : surface d'injection supprimée). Tests `060_cron.sql` inchangés et applicables.
- `scripts/backend/lint-sql.mjs` : `--schema public,private`, `--fail-on error`, échec aussi si la
  CLI sort en erreur ou ne se lance pas ; sortie brute encadrée par `::stop-commands::` à jeton
  aléatoire (pas d'injection de commandes de workflow). Exclure `extensions` (PostGIS, tiers) est
  correct : tout notre code est dans `public` et `private`.
- Reste factuel : constater le run CI vert (lead).
