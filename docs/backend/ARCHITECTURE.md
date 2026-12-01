# Backend Chrono Karting — architecture (v2)

Statut : **validé par `architect` le 2026-12-01** (Phase 0 de la mission backend).
Compagnon : [`DATA_MODEL.md`](DATA_MODEL.md) (tables, fonctions, politiques, correspondance des
champs). Faits Supabase vérifiés : [`.team/BACKEND_DOCS.md`](../../.team/BACKEND_DOCS.md).

Principe directeur : **le téléphone reste la source de l'interface**. Le backend est une
sauvegarde partagée entre appareils, plus quelques fonctions en ligne (classements, mode stand,
amis). Sans compte ou sans réseau, l'app fonctionne exactement comme aujourd'hui.

---

## 1. Vue d'ensemble

```mermaid
flowchart LR
  subgraph Phone["Téléphone (Expo)"]
    UI["Écrans"] --> SQLite[("SQLite local<br/>source de l'UI")]
    SQLite --> Outbox["File locale<br/>sync_outbox / sync_traces"]
    Outbox --> SE["SyncService"]
    AUTHC["AuthService<br/>LargeSecureStore"]
  end

  subgraph SB["Supabase — eu-west-3 (Paris)"]
    GoTrue["Auth<br/>e-mail, Google, Apple"]
    REST["PostgREST<br/>RPC + tables (RLS)"]
    PG[("Postgres 17<br/>public · private · extensions(PostGIS)")]
    ST["Storage<br/>traces (privé) · avatars (public)"]
    EF["Edge Functions<br/>delete-account · export-data<br/>verify-lap · storage-gc"]
    RT["Realtime<br/>Broadcast privé stand:&lt;id&gt;"]
    CRON["Supabase Cron (pg_cron)<br/>+ pg_net"]
    VAULT["Vault<br/>clé secrète pour cron→fonctions"]
  end

  AUTHC -- "JWT (clé publishable)" --> GoTrue
  SE -- "rpc sync_push / sync_pull / attach_trace" --> REST
  SE -- "PUT traces/&lt;uid&gt;/&lt;session&gt;.ckt" --> ST
  UI -- "classements, amis, nearest_tracks" --> REST
  UI -- "delete-account, export-data, verify-lap" --> EF
  UI <-- "lap / state / msg / ack" --> RT
  REST --> PG
  RT -- "autorisation : politiques sur realtime.messages" --> PG
  EF -- "service (clé secrète)" --> PG
  EF -- "service" --> ST
  CRON -- "SQL : purges, classements" --> PG
  CRON -- "net.http_post" --> EF
  VAULT -.-> CRON
```

| Brique | Rôle | Qui y accède |
|---|---|---|
| Auth | Comptes (e-mail + mot de passe, Google natif, Apple iOS). JWT d'une heure, rafraîchissement automatique. | App (clé publishable). |
| Postgres `public` | Tables synchronisées, catalogue de circuits, amis, sessions en direct, **RPC** exposées. | App via PostgREST, toujours sous RLS. |
| Postgres `private` | Fonctions utilitaires `security definer`, classements, files internes (suppressions Storage), limites de débit. **Non exposé** par l'API (`api.schemas = ["public"]`, `revoke all on schema private from anon, authenticated`). | Fonctions SQL, cron, Edge Functions (service). |
| Postgres `extensions` | PostGIS (`geography`), pg_cron, pg_net. Jamais dans `public`. | Fonctions SQL (noms qualifiés). |
| Storage | `traces` (privé, une trace compressée par session) ; `avatars` (lecture publique). | App (RLS `storage.objects`), Edge Functions. |
| Edge Functions | Ce qui demande la clé secrète ou du calcul : suppression de compte, export, vérification des tours, ménage du Storage. | App (JWT utilisateur), cron (clé secrète via Vault). |
| Realtime | Mode stand : canaux Broadcast **privés** `stand:<live_session_id>`. Aucun message stocké. | Pilote + invités (politiques sur `realtime.messages`). |
| Cron | Purges (tombes > 30 j, sessions en direct expirées, limites de débit, historique cron), reconstruction des classements, appel de `storage-gc`. | Interne. |

---

## 2. Environnements

| | Local (poste) | CI (GitHub Actions) | Staging | Production |
|---|---|---|---|---|
| Base | PGlite + PostGIS + pgTAP (pas de Docker sur ce poste) | `supabase start` (Docker) | Projet Supabase **Free**, `eu-west-3` | Projet Supabase, `eu-west-3`, Free en bêta fermée puis **Pro** (§7.5) |
| Migrations | harnais `supabase/tests/harness` | `supabase db reset` + `db lint` + `test db` | `supabase db push` automatique à chaque merge dans `backend` | `workflow_dispatch` **manuel**, saisie de confirmation, environnement GitHub protégé — déclenché par le propriétaire uniquement |
| Edge Functions | `deno test` | `deno test` + `functions serve` | `functions deploy` auto | manuel (même workflow) |
| Seed | `seed.sql` | `seed.sql` | **non** (données de démo seulement si besoin, jamais d'utilisateur de test) | **jamais** |
| Clés | clés de démo du CLI | clés de démo du CLI | secrets GitHub de l'environnement `staging` | secrets GitHub de l'environnement `production` |

- **Région UE `eu-west-3` (Paris)** pour staging et production (positions GPS = données personnelles
  RGPD, utilisateurs en France). Non modifiable après création : à vérifier à la création du projet.
- Le plan Free autorise **2 projets actifs** par organisation : staging + production les occupent.
- **Pause après 7 jours d'inactivité (Free)** : staging peut s'endormir entre deux merges (un
  projet en pause ne se réveille pas tout seul). `ops` ajoute un job GitHub planifié quotidien qui
  fait une requête REST légère sur staging, et note dans `BACKEND_SETUP.md` la restauration
  manuelle depuis le tableau de bord si la pause survient malgré tout.
- Production intouchable par les agents (règle 2) : aucun `db push`, `functions deploy`,
  `secrets set`, `config push` vers un projet distant depuis un poste ou un agent.

---

## 3. Identifiants et horloges

- **Identifiants générés par le client** : UUID textuels. Aujourd'hui l'app utilise
  `expo-crypto.randomUUID()` (**v4**). Les nouveaux objets passent en **UUID v7** (horodatage en
  tête → index B-tree compacts, tri par création) via une fonction `uuidv7()` de l'app (48 bits
  de temps ms + `getRandomBytes`). Les ids v4 existants **restent valides** : aucune réécriture,
  aucun remappage (le serveur accepte tout UUID textuel). Détail : DATA_MODEL §1.3.
- Les lignes créées par le serveur (amis, sessions en direct, vérifications, catalogue) ont un
  `uuid` serveur (`gen_random_uuid()` ; Postgres 17 n'a pas encore `uuidv7()`).
- **Deux horloges** sur chaque table synchronisée (héritage v1, conservé) :
  - `updated_at` **bigint, ms client** = version de la ligne pour « dernier modifié gagne » ;
  - `server_updated_at` **timestamptz, posé par trigger** (`clock_timestamp()`) = curseur de pull.
  La mission demande « `updated_at` mis à jour par trigger » : c'est `server_updated_at` qui joue
  ce rôle, `updated_at` ne peut pas changer de sens sans casser la v1 (voir DATA_MODEL §0).

---

## 4. Synchronisation hors ligne

### 4.1 Push (téléphone → serveur)

```mermaid
sequenceDiagram
  participant R as Repos SQLite
  participant Q as sync_outbox
  participant S as SyncService
  participant P as Postgres (sync_push)
  participant ST as Storage
  R->>Q: écriture locale + markDirty(entity,id,op)
  Note over Q: une entrée par (entity,id), la dernière op gagne
  S->>Q: lot ≤ 100 enregistrements (≤ 1 Mo)
  S->>P: rpc sync_push([{entity,id,updated_at,deleted_at,payload}])
  P-->>S: [{id, status: applied|stale|rejected, server_updated_at}]
  S->>Q: ack applied + stale (rejected : 5 essais puis erreur visible)
  S->>ST: PUT traces/<uid>/<session>.ckt (arrière-plan, Wi-Fi si choisi, reprise)
  S->>P: rpc attach_trace(session, sha256, octets, nb points)
```

- **Upsert idempotent par lots** : `sync_push(changes jsonb)` applique chaque enregistrement dans
  une sous-transaction ; un enregistrement invalide est `rejected` sans faire échouer le lot.
  Rejouer un lot déjà appliqué renvoie `stale` partout (même `updated_at`) → le client acquitte.
- **Dernier modifié gagne** : une écriture n'est appliquée que si son `updated_at` est
  **strictement** supérieur à celui stocké. Égalité = même version. Pas de fusion champ à champ
  (limite documentée, objets édités rarement).
- **Horloge client faussée** : `sync_push` rejette `updated_at > maintenant + 24 h`
  (`clock_skew`) — une ligne datée de 2099 deviendrait sinon inattaquable. (`sync_upsert` v1
  garde son comportement.)
- **Tombes** : suppression = `deleted_at` (= `updated_at`) ; le serveur **efface le contenu** de la
  ligne (trigger, plus seulement la RPC) et met en file la suppression de la trace Storage.
  Purge physique des tombes après **30 jours** (cron).
- **Traces en arrière-plan** : la ligne `sessions` part d'abord (légère, ~10 Ko avec les tours) ;
  la trace binaire compressée part ensuite, **séparément**, quand les conditions sont réunies
  (réseau, option « Wi-Fi uniquement », pas de session Live en cours). Reprise : la file
  `sync_traces` locale garde l'état ; un `PUT` interrompu est simplement refait (objet entier,
  ≤ 5 Mo, `x-upsert: true`). Le Storage refuse une trace dont la session n'existe pas encore côté
  serveur (politique) : aucun fichier orphelin par construction.
- **Jamais pendant une session Live** (règle existante du moteur). Exception unique : le mode
  stand, choisi explicitement par le pilote, n'envoie que des messages Broadcast (§6).

### 4.2 Pull (serveur → téléphone)

- `sync_pull(cursors jsonb, limit int)` : pour chaque entité, lignes dont
  `(server_updated_at, id) > curseur`, triées, en une seule requête (mobile faible : un aller-retour
  au lieu de deux par session en v1). Les sessions arrivent **avec leurs tours** et les
  métadonnées de trace ; la trace elle-même est téléchargée à la demande (ouverture de l'analyse)
  ou en arrière-plan en Wi-Fi.
- **Fenêtre de stabilité de 10 s** : `sync_pull` ne renvoie que les lignes avec
  `server_updated_at <= now() - 10 s`. Une transaction concurrente plus ancienne mais validée
  après la lecture serait sinon sautée à jamais (le `statement_timeout` des rôles API est de 8 s).
  Règle pour tout job serveur qui modifie une table synchronisée : transactions courtes (< 8 s).
- **Curseur trop vieux** : si un curseur est antérieur à `now() - 30 jours` (horizon de purge des
  tombes), `sync_pull` répond `reset_required: true` ; le client refait un pull complet et
  supprime localement les lignes **déjà envoyées** (`sync_uploaded`) absentes du serveur.
- Le client applique la règle LWW symétrique (`remoteWins`, inchangé).
- La v1 (`rpc('sync_upsert')` ligne à ligne + pull PostgREST par table) **continue de fonctionner**
  (DATA_MODEL §0.2) : les deux protocoles écrivent les mêmes tables avec les mêmes triggers.

### 4.3 Import des sessions locales à la création du compte

Inchangé dans le principe (`importLocal`, reprise par marqueurs `sync_uploaded`) mais par lots
`sync_push`, puis les traces en file `sync_traces`. Barre de progression = lignes puis traces.

---

## 5. Modèle de sécurité

1. **RLS activée sur toutes les tables de `public`**, deny par défaut : sans politique explicite,
   rien. `anon` n'a **aucun** droit sur les tables (`revoke all … from anon`) et aucun `execute`
   sur les fonctions (`revoke execute … from public, anon` systématique : les privilèges par
   défaut de Supabase accordent tout à `anon`).
2. **Propriété** : `user_id = (select auth.uid())` (forme `select` pour la mise en cache du plan)
   sur toutes les tables personnelles. Personne ne modifie les données d'un autre.
3. **Lectures croisées uniquement par fonctions `security definer`** qui renvoient le minimum
   (pseudo, temps) : classements, recherche de profils publics, liste d'amis, rejoindre une
   session en direct. Aucune politique « lire les lignes d'un autre » sur `profiles`, `sessions`,
   `laps`. Seule exception : `public_tracks` (catalogue public, colonne `created_by` non lisible).
4. **Écritures sensibles uniquement par RPC** : pseudo, profil public, avatar, amis, publication
   d'un circuit, sessions en direct, rattachement de trace. Protégé par des **privilèges de
   colonnes** (les politiques RLS ne filtrent pas les colonnes) ou par l'absence de politique
   d'écriture.
5. **Tables écrites par le serveur seul** (`lap_verifications`, classements, files) : aucune
   politique d'écriture pour `authenticated` ; seules les Edge Functions (clé secrète) ou des
   fonctions `security definer` y écrivent. Un utilisateur ne peut donc pas se déclarer « vérifié ».
6. **Fonctions `security definer`** : toujours `set search_path = ''`, noms entièrement qualifiés
   (`public.`, `extensions.`, `auth.`), vérification de `auth.uid()` en tête, propriétaire
   `postgres`, `execute` accordé à `authenticated` seulement. Les fonctions utilitaires vivent dans
   `private` (non exposé).
7. **Invariants dans la base, pas seulement dans les RPC** : tailles, bornes, formats, effacement
   des tombes, quotas → `CHECK` et triggers. Un appel PostgREST direct (contournant la RPC) reste
   soumis aux mêmes règles.
8. **Clés** : l'app ne contient que l'URL et la clé **publishable** (`sb_publishable_…`, repli
   legacy `anon`). La clé **secrète** (`sb_secret_…`) n'existe que dans les secrets des Edge
   Functions (injectée par la plateforme), dans **Vault** (appel cron → fonctions) et dans les
   secrets CI des environnements. Scan de secrets (gitleaks) en CI.
9. **Edge Functions** : `verify_jwt` par défaut ; `withSupabase({ auth: 'user' })` pour les
   fonctions appelées par l'app, `{ auth: 'secret' }` pour celles appelées par le cron
   (`verify_jwt = false` au niveau passerelle, contrôle de la clé secrète dans la fonction).
   Validation des entrées par schéma, erreurs `{ error: { code, message } }`, limitation de débit
   par utilisateur (table `private.rate_limits`).
10. **Realtime** : canaux privés seulement, « Allow public access » désactivé dans le projet,
    politiques sur `realtime.messages` (ne jamais réactiver la RLS de cette table : 42501).
    Les politiques sont mises en cache par connexion : un invité retiré reste connecté jusqu'à sa
    reconnexion ; la fin de session (statut `ended`) et l'expiration (12 h) bornent ce risque.
11. **Anti-triche** : `verify-lap` recalcule les tours avec `packages/timing-core` (le même code
    que l'app) à partir de la trace et des lignes **du circuit public** (pas de la copie de
    l'utilisateur). Limite assumée : cela prouve la **cohérence**, pas l'**authenticité** (une
    trace fabriquée de toutes pièces reste possible). Piste future : trames KartBox signées.

---

## 6. Fonctions en ligne

### 6.1 Classements (tours vérifiés)

- L'utilisateur demande la vérification d'une session (« Envoyer au classement ») →
  `verify-lap` lit la trace, recalcule avec les portes du **circuit public** lié, compare avec les
  tours du client (tolérance 5 ms), écrit `lap_verifications` (`verified` / `rejected` + raison).
- Un trigger tient à jour `private.leaderboard_best` (meilleur tour par circuit × pilote × type de
  kart × mois) ; le cron le **reconstruit chaque nuit** (réparation).
- Lecture : `get_leaderboard(track, scope 'all'|'friends', period 'all'|'month', kart_type)`
  → rang, **pseudo**, temps, type de kart, date. « Tous » : profils publics uniquement. « Amis » :
  amis acceptés (même privés : l'amitié est un consentement mutuel) + soi-même.
- Karts de location : `get_rental_kart_ranking(track, period)` → par numéro de kart : nombre de
  pilotes, meilleur tour, médiane des meilleurs tours ; **k-anonymat : un numéro n'apparaît
  qu'avec ≥ 3 pilotes distincts** ; aucun pseudo.

### 6.2 Mode stand (direct)

```mermaid
sequenceDiagram
  participant D as Pilote (Live)
  participant DB as Postgres
  participant RT as Realtime stand:<id>
  participant P as Stand (2e téléphone)
  D->>DB: rpc create_live_session() → {id, code 6 car., expires_at}
  D->>P: code ou lien chronokart://stand/<code>
  P->>DB: rpc join_live_session(code) → {id}
  D->>RT: subscribe (private)
  P->>RT: subscribe (private) puis "hello"
  D-->>P: state {lapN, last, best, running}
  D-->>P: lap {n, ms, s[], best, d} à chaque tour
  P-->>D: msg {id, c:"BOX"|"PLUS2"|"PUSH"|…, t?}
  D-->>P: ack {id} (le stand renvoie jusqu'à l'ack)
  D->>DB: rpc end_live_session(id)
```

- **Broadcast seulement, aucune table de messages, aucune position en base.** Messages JSON à clés
  courtes, ≤ 200 octets ; `config.broadcast = { self: false, ack: true }`.
- Connexion faible : livraison « au moins une fois » des messages du stand (renvoi jusqu'à `ack`,
  dédoublonnage par `id`) ; un stand qui (re)arrive envoie `hello`, le pilote répond `state`.
  Si le WebSocket est coupé, `channel.send` bascule en envoi HTTP.
- Compte requis pour le téléphone du stand (connexions anonymes désactivées : les activer
  obligerait à exclure `is_anonymous` de toutes les politiques ; option future).
- Pendant le Live, le seul trafic réseau est ce Broadcast (choix explicite du pilote).

### 6.3 Amis

Une ligne par paire (`friendships`, `user_low < user_high`), statuts `pending` / `accepted` /
`blocked`. Écriture uniquement par RPC (`request_friend(pseudo)`, `respond_friend_request`,
`remove_friend`, `block_user`, `unblock_user`). Le bloqué ne voit pas le blocage ; un blocage
empêche demandes, classement « amis » et accès à une session en direct du bloqueur.

---

## 7. Dimensionnement (plan Free)

Limites Free (doc du 2026-12-01) : base **500 Mo**, Storage **1 Go**, egress **5 Go/mois**,
50 000 MAU, 500 000 invocations de fonctions, 2 M messages Realtime/mois, 200 connexions Realtime
simultanées, fichier ≤ 50 Mo, **pause après 7 jours d'inactivité**, **aucune sauvegarde**.

### 7.1 Taille d'une session (mesurée)

Mesure sur une trace synthétique avec bruit (Node, `zlib`), donc plutôt pessimiste :

| Session (15 min) | Points | v1 : JSON colonnes → gzip → base64 (dans Postgres) | v2 : binaire delta → gzip (Storage) |
|---|---|---|---|
| KartBox 25 Hz | 22 500 | **474 Ko** (21,6 o/point) | **126 Ko** (5,8 o/point) |
| Téléphone 10 Hz | 9 000 | 196 Ko | 59 Ko |
| Téléphone 1 Hz | 900 | 20 Ko | 7 Ko |
| KartBox 25 Hz, 1 h | 90 000 | 1,9 Mo | 505 Ko |

- Gain v2 : **÷ 3,7** par rapport au transport v1, **÷ 11** par rapport au JSON brut ; et la trace
  quitte la base (la base Free de 500 Mo n'aurait tenu qu'environ 900 sessions KartBox en v1).
- IMU (option KartBox, 25 Hz, 6 axes) : estimé ~ 100 Ko de plus par 15 min.
- Lignes en base par session : `sessions` ~ 1,5 Ko + 15 tours × ~ 400 o + index ≈ **8-10 Ko**.

### 7.2 Format de trace `CKT1` (`.ckt`)

Binaire petit-boutiste, colonnes contiguës (meilleure compression), entiers en **varint zigzag
des deltas**, puis **gzip niveau 9** (fflate dans l'app, `DecompressionStream('gzip')` dans Deno) :

- en-tête : magic `CKT1`, version u8, drapeaux u8 (IMU, altitude), réservé u16, nb points u32,
  nb échantillons IMU u32 ;
- points : `t` (0,1 ms), `lat`/`lon` (1e-7°, 1,1 cm), `speed` (cm/s), `heading` (0,01°),
  `hAcc` (dm), `alt` (dm), `sats`, `fixType`, `source` (0 kartbox, 1 phone, 2 replay) ; valeur
  `null` = 0, valeurs décalées de +1 ;
- IMU : `t` (0,1 ms), `ax ay az` (mG), `gx gy gz` (0,1 °/s, null possible).

Pertes de précision bornées (≤ 1 cm, ≤ 0,05 ms) : sans effet mesurable sur un temps au
centième ; la tolérance de `verify-lap` (5 ms) les couvre. Le module de codage est **partagé**
entre l'app et les Edge Functions (`packages/trace-format`, tests sur aller-retour et vecteurs fixes).
`sessions.trace_sha256` (SHA-256 du fichier) sert d'empreinte : nouvelle trace ⇒ vérifications
annulées.

### 7.3 Capacité estimée sur Free

Profil type : 8 sessions de 15 min par mois.

| Ressource | KartBox 25 Hz | Téléphone 1 Hz | Limite atteinte vers |
|---|---|---|---|
| Storage (traces) | ~ 1 Mo / utilisateur / mois | ~ 60 Ko | **~ 1 000 mois-utilisateurs KartBox** (ex. 80 pilotes KartBox pendant un an) |
| Base (lignes) | ~ 80 Ko / utilisateur / mois | idem | ~ 5 500 mois-utilisateurs (base vide de Supabase ≈ 60 Mo déduits) |
| Egress | ~ 2 × trace (2e appareil, vérification, export) ≈ 2 Mo / mois | ~ 0,1 Mo | ~ 2 500 utilisateurs KartBox actifs / mois |
| Realtime | ~ 400 messages par session suivie | | ~ 5 000 sessions stand / mois ; 100 paires simultanées |

Le **Storage** est le premier goulot ; la base ne l'est plus.

### 7.4 Purges et quotas

| Purge (cron) | Fréquence |
|---|---|
| Tombes (`deleted_at`) de plus de 30 jours, toutes tables synchronisées | quotidienne 03:15 UTC |
| Fichiers à supprimer (`private.storage_deletions`) puis orphelins de `traces` et `avatars` (> 24 h, sans ligne correspondante) via `storage-gc` | toutes les heures / quotidienne |
| Sessions en direct expirées (statut `ended` après 12 h, lignes supprimées après 7 jours) | toutes les 15 min |
| Vérifications rejetées > 90 jours, `private.rate_limits` > 2 jours, `cron.job_run_details` > 7 jours | quotidienne |
| Reconstruction de `private.leaderboard_best` | quotidienne 03:45 UTC |
| Relevé d'usage (`pg_database_size`, somme Storage) dans `private.usage_snapshots` | quotidienne |

Quotas par utilisateur (anti-abus, appliqués par la base ; erreur `quota_exceeded`) :
sessions vivantes **5 000**, circuits **200**, karts **100**, boîtiers **10**, réglages
**200**, tours par session **1 000** ; trace **≤ 5 Mo par fichier** (`file_size_limit`) et
**≤ 100 Mo par utilisateur** (≈ 800 sessions KartBox de 15 min) ; avatar **≤ 512 Ko**
(redimensionné côté app en 256 × 256, pas de transformation d'images sur Free).

### 7.5 Passage au plan Pro (25 $/mois)

Passer en Pro **dès que l'un de ces seuils est atteint** (alerte `ops` à 70 %) :

- base > **350 Mo**, Storage > **700 Mo**, egress > **3,5 Go** sur un mois, pic Realtime
  > **150** connexions, MAU > **35 000** ;
- **ou** au lancement public de l'app sur les stores (production sans sauvegarde automatique et
  avec risque de pause = inacceptable pour des données d'utilisateurs).

En attendant (bêta fermée) : `ops` planifie un `supabase db dump` quotidien **et** une copie des
buckets (API S3 de Storage) vers un stockage externe chiffré — un dump de base ne contient pas les
fichiers. Pro apporte 8 Go de base, 100 Go de Storage, 250 Go d'egress, sauvegardes quotidiennes
7 jours, plus de pause.

---

## 8. Données personnelles (pour `docs/privacy.md`)

Nouvelles données côté serveur par rapport à la v1 : pseudo, avatar, profil public oui/non,
liens d'amitié et blocages, boîtiers (numéro de série, version de firmware), tours vérifiés et
classements (pseudo + temps, profils publics seulement), statistiques anonymes des karts de
location (k ≥ 3), sessions en direct (identifiants et code, **aucune position ni message
stocké**). Les traces GPS passent de la base au Storage (même région, même finalité).
