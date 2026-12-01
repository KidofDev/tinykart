# Backend Chrono Karting — modèle de données (v2)

Statut : **VALIDÉ par `architect` le 2026-12-01**. Source de vérité pour `db` (migrations SQL),
`api` (Storage, Edge Functions, Realtime, Cron) et `client` (synchro). Toute modification passe
par une ligne `CONTRACT:` dans `.team/DECISIONS.md` et reste compatible en arrière.
Architecture d'ensemble : [`ARCHITECTURE.md`](ARCHITECTURE.md).

---

## 0. Compatibilité avec la v1 publiée

### 0.1 Ce que l'app publiée appelle (contrat figé)

Migrations v1 : `20261130000000_init.sql`, `20261130000100_sync_tombstones.sql`. **On ne les
modifie pas** ; tout passe par de nouvelles migrations. L'app v1 (`app/src/services/sync/backend.ts`)
utilise exactement :

| Appel v1 | Doit continuer à marcher |
|---|---|
| `rpc('sync_upsert', {entity, row_id, payload, row_updated_at, row_deleted_at})` → `boolean` | même signature `(text, text, jsonb, bigint, bigint)`, mêmes entités `profile/track/kart/session`, même règle « strictement plus récent », `row_id` texte ≤ 64 |
| `from(profiles\|tracks\|karts).select('*')` + filtre `server_updated_at`/`id`, tri, limite | colonnes `id`, `updated_at`, `deleted_at`, `server_updated_at`, `data` (tracks/karts), `first_name, level, kart_type, category, units` (profiles) |
| `from('sessions').select('id, track_id, started_at, summary, updated_at, deleted_at, server_updated_at')` | ces colonnes |
| `from('sessions').select('fixes_gz, imu_gz').eq('id', …)` et `from('laps').select('data').eq('session_id', …).order('n')` | colonnes legacy conservées |
| `select('*')` sur `profiles, tracks, karts, sessions, laps, setups` (export) | ces 6 tables existent |
| `rpc('delete_my_account')` | supprime tout, y compris (désormais) les fichiers Storage via la file |

Ajouter des colonnes est sans risque (le client lit `data`/`summary`, ignore le reste).

### 0.2 Stratégie

1. **Les colonnes JSON v1 restent la forme canonique** de ce que l'app envoie et relit
   (`tracks.data` = objet `Track`, `karts.data` = `Kart`, `sessions.summary` = `SessionSummary`,
   `laps.data` = `Lap`). Les **colonnes typées** ajoutées (nom, temps en ms entiers, géométries…)
   sont des **projections dérivées par trigger** `BEFORE INSERT OR UPDATE` : elles sont remplies
   quel que soit le chemin d'écriture (v1, v2, PostgREST direct) et toujours recalculées
   (une valeur écrite par le client y est écrasée). Lecture avec conversions **sûres** : une valeur
   illisible donne `NULL`, jamais une erreur qui bloquerait la file d'un client v1.
2. `sync_upsert` est **redéfini** (nouvelle migration, même signature) comme une enveloppe de
   `private.apply_change(…, legacy => true)` : un seul code d'application pour v1 et v2.
3. Les traces quittent la base pour le Storage (format `CKT1`). Les colonnes `fixes_gz`/`imu_gz`
   restent **uniquement** pour les clients v1 (écrites si envoyées, relues par eux) ; la v2 ne les
   écrit jamais. Suppression des colonnes legacy dans une migration ultérieure, quand plus aucun
   client v1 ne synchronise (`ops` suit la version minimale ; voir §7).
4. Aucun projet distant n'existe encore : il n'y a aucune donnée v1 réelle à convertir. La
   compatibilité est donc gardée parce qu'elle coûte peu, pas pour migrer des données.

### 0.3 Ambiguïtés de la mission, tranchées

| # | Point | Décision |
|---|---|---|
| A1 | « `updated_at` mis à jour par trigger » vs v1 où `updated_at` = horloge client (LWW) | Tables synchronisées : `updated_at bigint` = **version client (ms)**, `server_updated_at timestamptz` = **trigger** (curseur). Tables serveur (non synchronisées) : `created_at`/`updated_at timestamptz` par trigger. |
| A2 | « `id uuid` » vs v1 `id text` (PK `(user_id, id)`) | Tables synchronisées : **`id text` conservé** (contient un UUID textuel ; v7 pour les nouveaux objets), PK `(user_id, id)`. Changer le type casserait `sync_upsert` et les FK composites. Tables serveur : `uuid`. |
| A3 | `tracks` avec statut privé / public / vérifié | **Deux tables** : `tracks` = circuits personnels synchronisés (privés, LWW) ; `public_tracks` = **catalogue** partagé (`public`, `verified`, `hidden`), créé par `publish_track`, figé (le créateur ne peut plus le modifier). Les classements portent sur `public_tracks`. |
| A4 | `setups` « réutilisables » vs v1 `setups` (réglage d'une session) | v1 `setups` gardée telle quelle (**legacy**, copie de `summary.setup`, toujours écrite pour les clients v1). Nouvelle table **`setup_presets`** pour les réglages réutilisables. Le réglage d'une session = `sessions.setup` (dérivé de `summary.setup`). |
| A5 | `stand_messages` ou Broadcast | **Broadcast seulement**, aucune table de messages, aucune position stockée. |
| A6 | Classement : vue matérialisée ou vue | **Table `private.leaderboard_best`** tenue par trigger + reconstruction nocturne par cron ; lue uniquement via `get_leaderboard` (`security definer`). |
| A7 | « profils publics lisibles par tous les connectés » | Lecture **par fonctions** renvoyant pseudo (+ avatar) seulement. Aucune politique de lecture croisée sur `profiles` (prénom, niveau, catégorie restent privés). |
| A8 | Classement « amis » et profils privés | Scope `friends` = amis **acceptés** (même privés : consentement mutuel) + soi-même. Scope `all` = profils publics seulement. |
| A9 | Laps : colonnes communes de synchro | **Exception** : un tour n'est pas une entité synchronisée, il fait partie de l'agrégat session (remplacé en bloc). Pas d'`id`/`updated_at`/`deleted_at` propres. |
| A10 | Karts de location : « centre » | Le centre = un **circuit public** (`center_track_id → public_tracks`). Le numéro est un texte (`"12"`, `"A3"`). |
| A11 | Second téléphone du mode stand | **Compte requis** (pas de connexion anonyme). |
| A12 | Statistiques karts de location et vie privée | Agrégat anonyme sur **tous** les tours vérifiés du centre (la vérification est une action volontaire), **k ≥ 3 pilotes distincts** par numéro, aucun pseudo. Mention dans `privacy.md`. |
| A13 | Catalogue de circuits sans compte | Lisible par les **connectés** seulement (conforme à la mission). Option future : lecture `anon`. |
| A14 | Numéro de série du boîtier (le firmware n'en expose pas) | `devices.serial` = numéro firmware quand l'info v2 l'exposera, sinon `ble:` + 16 hex du SHA-256 de l'identifiant BLE local. |
| A15 | Tours « vérifiés » | Preuve de **cohérence** trace ↔ tours avec les portes du circuit public, pas d'**authenticité** (trace fabriquée possible). Risque documenté. |

---

## 1. Conventions

### 1.1 Schémas

| Schéma | Contenu | Exposé par l'API |
|---|---|---|
| `public` | tables de l'app, RPC | oui (`api.schemas = ["public"]`) |
| `private` | fonctions utilitaires (dont celles appelées dans les politiques), tables internes (classements, files, limites de débit, relevés d'usage) | **non** ; `grant usage on schema private to authenticated` (nécessaire pour les fonctions appelées dans les politiques RLS) mais **aucun** droit sur ses tables et `execute` accordé fonction par fonction |
| `extensions` | `postgis`, `pg_cron`, `pg_net` | non |

### 1.2 Colonnes communes

Tables **synchronisées** (`tracks`, `karts`, `sessions`, `devices`, `setup_presets` ; `profiles`
a son propre schéma de clé) :

| Colonne | Type | Rôle |
|---|---|---|
| `user_id` | `uuid not null default auth.uid() references auth.users on delete cascade` | propriétaire |
| `id` | `text not null`, UUID textuel (v7 pour les nouveaux) | id client ; PK `(user_id, id)` |
| `created_at` | `timestamptz not null default now()` | **ajoutée** aux tables v1 (les lignes existantes reçoivent l'heure de la migration) |
| `updated_at` | `bigint not null` | version client, ms epoch (LWW) |
| `deleted_at` | `bigint` | tombe (ms client), contenu effacé par trigger |
| `server_updated_at` | `timestamptz not null default now()` | curseur, posé par `private.touch_server_updated_at()` |

`public.touch_server_updated_at()` (v1) est **redéfinie** pour utiliser `clock_timestamp()`
(ordre strict dans un lot). Tables **serveur** : `id uuid default gen_random_uuid()`,
`created_at`/`updated_at timestamptz` (trigger `private.set_updated_at()`).

### 1.3 Identifiants : UUID v7 côté client

- **Aujourd'hui** : `app/src/services/registry.ts` → `newId = () => randomUUID()` d'`expo-crypto`
  = **UUID v4**. Utilisé pour sessions, circuits (éditeur, création en roulant), karts, import.
  L'import de fichier (`keepId`) garde l'id du fichier, lui-même produit par l'app → UUID.
  Le profil a l'id fixe `'me'`. Les tests utilisent `'t1'`, `'s1'` (texte libre accepté par v1).
- **Passage en v7, sans casser** : `client` remplace `newId` par `uuidv7()` (48 bits de temps ms
  + version 7 + variante + 74 bits aléatoires via `expo-crypto.getRandomBytes`, pur TS, testé).
  Les ids v4 existants ne changent pas : texte UUID dans les deux cas, aucune colonne à migrer,
  aucune référence (`sessions.track_id`, `setup.kartId`) à réécrire.
- **Validation serveur** : `sync_push` exige un UUID textuel (toute version, regex
  `^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`, minuscules) sauf `profile` (`'me'`) ;
  `sync_upsert` v1 garde « texte ≤ 64 ». Si un client trouve un id local non conforme (seul cas
  imaginable : fichier importé d'une autre source), il le **remappe** avant son premier `sync_push`
  (nouvel id v7 + mise à jour des références locales) — migration SQLite v3, `client`.

### 1.4 Unités

Temps en **ms**, distances en **m**, vitesses en **m/s**, angles en degrés (nord, sens horaire),
dates client en **ms epoch** (`bigint`), dates serveur en `timestamptz`. Les temps de tour sont
des flottants dans l'app (passage interpolé) : JSON canonique = flottant exact ; colonne typée =
**`int` arrondi** (`round()`), utilisée pour les classements et les index.

### 1.5 Fonctions `security definer`

`set search_path = ''`, noms qualifiés, `auth.uid()` vérifié en tête (`28000` sinon), propriétaire
`postgres`, `revoke execute … from public, anon; grant execute … to authenticated` (ou à aucun rôle
pour les fonctions de cron). Erreurs métier : `raise exception '<code>' using errcode = 'P0001'`
avec les codes listés dans chaque fonction (le client les mappe vers i18n).

---

## 2. Tables

Notation RLS : **S** select, **I** insert, **U** update, **D** delete ; « propre » =
`user_id = (select auth.uid())`. `anon` : `revoke all` sur toutes les tables, aucune politique.

### 2.1 `profiles` (v1, enrichie)

| Colonne | Type | Contraintes | Origine |
|---|---|---|---|
| `id` | uuid PK → `auth.users` cascade | | v1 |
| `first_name` | text | ≤ 60 | v1 (privé) |
| `level` | text | `beginner/regular/advanced/competition` | v1 |
| `kart_type` | text | `rental/twoStroke/fourStroke/electric` | v1 |
| `category` | text | ≤ 60 | v1 |
| `units` | text | `kmh/mph` | v1 |
| `updated_at` | bigint | | v1 (LWW) |
| `server_updated_at` | timestamptz | trigger | v1 |
| `language` | text not null default `'system'` | `system/fr/en` | **ajout** (synchro v2) |
| `username` | text | `^[A-Za-z0-9_.-]{3,20}$` ; unique sur `lower(username)` | **ajout**, par RPC seulement |
| `is_public` | boolean not null default **false** | `check (not is_public or username is not null)` | **ajout**, par RPC seulement |
| `avatar_path` | text | `^<id>/[0-9a-f-]{36}\.(webp\|jpg\|png)$` | **ajout**, par RPC seulement |
| `created_at` | timestamptz default now() | | **ajout** |

- Index : `unique (lower(username))`, partiel `(is_public) where is_public`.
- RLS : S/I/U/D propre (v1, inchangé). **Privilèges de colonnes** (nouvelle migration) :
  `revoke insert, update on profiles from authenticated` puis
  `grant insert (id, first_name, level, kart_type, category, units, updated_at, language)` et
  `grant update (first_name, level, kart_type, category, units, updated_at, language)` →
  `username`, `is_public`, `avatar_path` ne changent que par `set_username`,
  `set_profile_visibility`, `set_avatar` (`security definer`). `sync_upsert` v1 n'écrit que des
  colonnes autorisées : compatible. Supprimer la politique D (personne ne supprime son profil
  seul ; la suppression passe par le compte).
- Triggers : `profiles_touch` (v1) ; `on_auth_user_created` (v1) inchangé (crée la ligne vide,
  privée par défaut).

### 2.2 `devices` (nouvelle, synchronisée)

| Colonne | Type | Contraintes |
|---|---|---|
| communes §1.2 | | PK `(user_id, id)` |
| `serial` | text not null | ≤ 64 (voir A14) |
| `name` | text | ≤ 60 |
| `hw_rev` | smallint | 0..255 |
| `fw_version` | text | `^\d{1,3}\.\d{1,3}\.\d{1,3}$` |
| `protocol_version` | smallint | 0..255 |
| `features` | smallint | 0..255 (bits de l'InfoFrame) |
| `last_seen_at` | bigint | ms client, dernière connexion BLE |

- Index : `(user_id, serial)` (non unique : deux téléphones peuvent créer la même fiche hors
  ligne ; l'app fusionne), curseur `(user_id, server_updated_at, id)`, partiel
  `(deleted_at) where deleted_at is not null`.
- RLS : S/I/U propre ; **pas de D** (suppression = tombe via synchro, purge par cron).
- Triggers : touch, tombe (`deleted_at` → `name`/`fw_version` à NULL), quota (10).

### 2.3 `karts` (v1, enrichie — karts possédés et de location)

`data jsonb` = objet `Kart` étendu (champs **optionnels** ajoutés au contrat, `CONTRACT:` lead) :
`kind?: 'owned' | 'rental'`, `kartType?: KartType | null`, `rentalNumber?: string | null`,
`centerTrackId?: string | null` (id d'un `public_tracks`).

| Colonne dérivée (trigger `karts_derive`) | Type | Source |
|---|---|---|
| `name` | text | `data.name` (≤ 60) |
| `kind` | text not null default `'owned'` | `data.kind` ∈ `owned/rental` sinon `owned` |
| `kart_type` | text | `data.kartType` ∈ valeurs de `profiles.kart_type` (location ⇒ `rental`) |
| `rental_number` | text | `data.rentalNumber` (≤ 8), seulement si `kind = 'rental'` |
| `center_track_id` | uuid | `data.centerTrackId` si UUID valide |

- Contrainte nouvelle (`not valid`) : `pg_column_size(data) <= 8192`.
- Index : curseur `(user_id, server_updated_at, id)` (remplace `karts_cursor`),
  `(center_track_id, rental_number) where kind = 'rental'`, partiel tombes.
- RLS : v1 inchangée (S/I/U/D propre). Supprimer la politique D v1 (la v1 ne l'utilise pas).
- Triggers : touch, derive, tombe (`data := '{}'`), quota (100).

### 2.4 `tracks` (v1, enrichie — circuits personnels)

`data jsonb` = objet `Track` ; champ optionnel ajouté au contrat : `publicTrackId?: string | null`.

| Colonne dérivée (trigger `tracks_derive`) | Type | Source |
|---|---|---|
| `name` | text | `data.name` (≤ 80) |
| `country` | char(2) | `data.country` majuscules si `^[A-Z]{2}$` |
| `city` | text | `data.city` (≤ 80) |
| `source` | text | `builtin/user/imported` |
| `direction` | smallint | -1/0/1 |
| `length_m` | real | `data.lengthM` si 50..20 000 |
| `start_line` | `extensions.geography(LineString, 4326)` | `data.start.a → data.start.b` |
| `split_lines` | `extensions.geography(MultiLineString, 4326)` | `data.splits[]` **dans l'ordre** |
| `outline` | `extensions.geography(LineString, 4326)` | `data.outline[]` (≥ 2 points, ≤ 5 000) |
| `anchor` | `extensions.geography(Point, 4326)` | milieu de `start_line` (sinon 1er point de `outline`) |
| `public_track_id` | uuid | `data.publicTrackId` si UUID valide |

- Coordonnées rejetées (géométrie NULL) hors `lat ∈ [-90, 90]`, `lon ∈ [-180, 180]`.
- Contrainte nouvelle (`not valid`) : `pg_column_size(data) <= 262144`.
- Index : GIST `(anchor)`, GIST `(outline)`, `(public_track_id)`, curseur
  `(user_id, server_updated_at, id)` (remplace `tracks_cursor`), partiel tombes.
- RLS : v1 (propre). Supprimer D.
- Triggers : touch, derive, tombe (`data := '{}'`, géométries NULL), quota (200).
- `sessions.track_id` reste une **référence souple** (pas de FK : circuits intégrés non
  synchronisés, ordre d'arrivée libre, circuit supprimé ⇒ sessions détachées par l'app).

### 2.5 `public_tracks` (nouvelle — catalogue)

| Colonne | Type | Contraintes |
|---|---|---|
| `id` | uuid PK default `gen_random_uuid()` | |
| `name` | text not null | 2..80 |
| `country` | char(2) | `^[A-Z]{2}$` |
| `city` | text | ≤ 80 |
| `start_line` | geography(LineString,4326) **not null** | |
| `split_lines` | geography(MultiLineString,4326) | |
| `outline` | geography(LineString,4326) | |
| `anchor` | geography(Point,4326) not null | |
| `direction` | smallint not null | -1/0/1 |
| `length_m` | real | 150..5 000 |
| `track` | jsonb not null | objet `Track` prêt à télécharger (`id` = cet uuid, `source: 'imported'`) |
| `status` | text not null default `'public'` | `public/verified/hidden` |
| `geometry_version` | int not null default 1 | +1 à chaque modification des portes (admin) |
| `created_by` | uuid → `auth.users` **on delete set null** | **non lisible** par `authenticated` |
| `source_track_id` | text | id du circuit personnel d'origine |
| `created_at`, `updated_at` | timestamptz | trigger |

- Index : GIST `(anchor)`, GIST `(outline)`, `(status)`, `(country, lower(name))`,
  `(created_by)`.
- RLS : S pour `authenticated` si `status in ('public','verified')`. **Aucune** écriture
  (création par `publish_track`, modération/vérification par service ou SQL admin).
  Privilèges de colonnes : `grant select (toutes sauf created_by)`.
- Le créateur ne modifie plus le circuit publié (sinon il pourrait déplacer la ligne sous un
  classement). Un changement de géométrie par l'admin incrémente `geometry_version` ⇒ les
  vérifications d'une autre version sortent du classement (trigger).
- Téléchargement dans l'app : la copie locale prend **id = `public_tracks.id`** et
  `publicTrackId` = le même ⇒ deux appareils du même pilote produisent la même ligne `tracks`.

### 2.6 `sessions` (v1, enrichie)

| Colonne | Type | Origine |
|---|---|---|
| `user_id`, `id`, `track_id`, `started_at` (bigint ms), `summary` jsonb, `updated_at`, `deleted_at`, `server_updated_at` | | v1 |
| `fixes_gz`, `imu_gz` | text | v1 **legacy** (clients v1 seulement) |
| `created_at` | timestamptz | ajout |
| **dérivées de `summary`** (trigger `sessions_derive`) : | | |
| `name` | text ≤ 80 | `summary.name` |
| `started_on` | timestamptz | `to_timestamp(started_at / 1000.0)` |
| `ended_at` | bigint | `summary.endedAt` |
| `source` | text | `kartbox/phone/replay` |
| `lap_count` | int | 0..1000 |
| `best_lap_ms`, `theoretical_best_ms` | int | `round(…)`, 1..3 600 000 |
| `consistency` | real | 0..100 |
| `setup` | jsonb | `summary.setup` |
| `kart_id` | text | `summary.setup.kartId` |
| `weather` | text | `dry/damp/wet` |
| `air_temp_c`, `track_temp_c` | real | -30..80 |
| `notes` | text ≤ 2 000 | `summary.setup.notes` |
| **écrites par `sync_push` v2** (payload, hors `summary`) : | | |
| `device_id` | text | id d'un `devices` (souple) |
| `gps_rate_hz` | real | 0..50 |
| `gps_quality` | text | `none/poor/fair/good` (`SignalQuality`) |
| `gps_hacc_median_m` | real | 0..100 |
| **écrites par `attach_trace` seulement** : | | |
| `trace_path` | text | `<user_id>/<id>.ckt` |
| `trace_format` | text | `ckt1` |
| `trace_bytes` | int | ≤ 5 242 880 |
| `trace_sha256` | text | 64 hex |
| `trace_fix_count`, `trace_imu_count` | int | |
| `trace_uploaded_at` | timestamptz | |

- Contraintes nouvelles (`not valid`) : `pg_column_size(summary) <= 16384`.
- Index : curseur `(user_id, server_updated_at, id)` (remplace `sessions_cursor`),
  `(user_id, track_id)`, `(user_id, started_at desc)`, `(user_id, kart_id)`, partiel tombes.
- RLS : v1 (propre) ; supprimer D. **Privilèges de colonnes** : `revoke insert, update` puis
  `grant` sur toutes les colonnes **sauf** `trace_*` (écrites par `attach_trace`, `security definer`).
  Les colonnes dérivées n'ont pas besoin de protection (recalculées par trigger).
- Triggers :
  - `sessions_touch` (v1), `sessions_derive` ;
  - `sessions_tombstone` (BEFORE) : si `deleted_at` non NULL ⇒ `summary := '{}'`, `track_id`,
    `fixes_gz`, `imu_gz`, `setup`, `notes`, `trace_*` := NULL ;
  - `sessions_after_change` (AFTER, fonction **`security definer`** : elle écrit dans des tables
    sans droit pour `authenticated`) : tombe ⇒ supprime `laps`, `setups`, `lap_verifications` de la
    session et met `traces/<uid>/<id>.ckt` dans `private.storage_deletions` ; `trace_sha256`
    modifié ⇒ supprime les `lap_verifications` de la session. Les autres triggers restent invoker ;
  - les politiques **D de `laps` et `setups` sont conservées** (`sync_upsert`/`apply_change`, en
    invoker, y suppriment les tours d'une session remplacée) ; seules celles de `profiles`,
    `tracks`, `karts`, `sessions` sont retirées (la v1 ne supprime jamais directement ; les tests
    v1 « B ne supprime rien de A » restent verts) ;
  - quota (5 000 sessions vivantes).

### 2.7 `laps` (v1, enrichie)

PK v1 `(user_id, session_id, n)` (couvre la FK vers `sessions`). `data jsonb` = objet `Lap`.

| Colonne dérivée (trigger `laps_derive`) | Type | Source |
|---|---|---|
| `time_ms` | int | `round(data.timeMs)`, 1..3 600 000 |
| `distance_m` | real | `data.distanceM` |
| `sector_ms` | int[] | `data.sectorMs` (éléments NULL conservés) |
| `max_speed`, `min_speed` | real | m/s, 0..60 |
| `valid` | boolean | `data.valid` (défaut false) |
| `start_t`, `end_t` | double precision | ms horloge de session |
| `fix_start`, `fix_end` | int | `data.fixRange` (index dans la trace) |

- Contraintes nouvelles (`not valid`) : `n between 1 and 1000`, `pg_column_size(data) <= 4096`.
- Index : PK suffit (lectures par session). Pas de lecture croisée.
- RLS : v1 (propre). Le client v2 n'écrit jamais `laps` directement (agrégat session).
- Pas de colonnes de synchro (A9).

### 2.8 `setups` (v1, legacy) et `setup_presets` (nouvelle, synchronisée)

`setups` : inchangée, toujours écrite par `apply_change` pour la compatibilité de l'export v1.
Ne plus la lire côté v2 (`sessions.setup` fait foi).

`setup_presets` :

| Colonne | Type | Contraintes |
|---|---|---|
| communes §1.2 | | PK `(user_id, id)` |
| `name` | text not null | 1..60 |
| `kart_id` | text | réf. souple `karts.id` |
| `values` | jsonb not null default `'{}'` | ≤ 16 Ko ; clés connues : celles de `SetupNotes` (pressions bar, gomme, pignon/couronne) + `carburetor` (gicleurs, aiguille), `gearRatio`, `rideHeight`, `notes` |

- Index : curseur, `(user_id, kart_id)`, partiel tombes.
- RLS : S/I/U propre, pas de D. Triggers : touch, tombe (`values := '{}'`), quota (200).

### 2.9 `lap_verifications` (nouvelle, écrite par le serveur seul)

| Colonne | Type | Contraintes |
|---|---|---|
| `id` | uuid PK default `gen_random_uuid()` | |
| `user_id` | uuid not null → `auth.users` cascade | |
| `session_id` | text not null | FK `(user_id, session_id)` → `sessions (user_id, id)` **on delete cascade** |
| `lap_n` | int not null | unique `(user_id, session_id, lap_n)` |
| `public_track_id` | uuid not null → `public_tracks` cascade | |
| `geometry_version` | int not null | |
| `status` | text not null | `verified/rejected` |
| `reason` | text | `mismatch, lap_count, gap, speed, accuracy, replay_source, no_trace, track_not_public, invalid_lap` |
| `time_ms` | int | temps **recalculé** par le serveur |
| `client_time_ms` | int | temps envoyé par l'app |
| `sector_ms` | int[] | recalculés |
| `kart_type` | text not null default `'unknown'` | instantané (kart de la session, sinon profil) |
| `rental_number` | text | instantané si kart de location de ce centre |
| `driven_at` | timestamptz not null | `sessions.started_on` |
| `trace_sha256` | text not null | trace utilisée |
| `algo_version` | text not null | version de `timing-core` |
| `verified_at` | timestamptz default now() | |

- Index : `(public_track_id, status, time_ms)`, `(user_id, verified_at desc)`,
  FK `(user_id, session_id)` couverte par l'unique.
- RLS : S propre. **Aucune** politique I/U/D : seule l'Edge Function `verify-lap` (clé secrète)
  écrit, via `private.record_verifications(…)`.
- Triggers : AFTER INSERT/UPDATE/DELETE ⇒ mise à jour de `private.leaderboard_best`.

### 2.10 `private.leaderboard_best` (nouvelle, interne)

| Colonne | Type |
|---|---|
| `public_track_id` | uuid → `public_tracks` cascade |
| `user_id` | uuid → `auth.users` cascade |
| `kart_type` | text |
| `month` | date (1er du mois, fuseau `Europe/Paris`) |
| `best_time_ms` | int |
| `verification_id` | uuid |
| `driven_at` | timestamptz |

PK `(public_track_id, user_id, kart_type, month)` ; index
`(public_track_id, month, best_time_ms)`, `(user_id)`. Mise à jour incrémentale par trigger
(insertion : garder le minimum ; suppression : recalculer la clé depuis `lap_verifications`),
reconstruction complète par `private.rebuild_leaderboard()` (cron). Ne contient que les
vérifications `verified` dont `geometry_version` = version courante du circuit. Aucun droit pour
`authenticated` : lecture par `get_leaderboard` seulement. « Tous temps » = minimum sur les mois.

### 2.11 `friendships` (nouvelle)

| Colonne | Type | Contraintes |
|---|---|---|
| `user_low`, `user_high` | uuid → `auth.users` cascade | `user_low < user_high` ; PK `(user_low, user_high)` |
| `requested_by` | uuid not null | ∈ {low, high} |
| `status` | text not null | `pending/accepted/blocked` |
| `blocked_by` | uuid | non NULL ssi `status = 'blocked'` |
| `created_at`, `updated_at` | timestamptz | trigger |

- Index : `(user_high)` (la PK couvre `user_low`).
- RLS : S si `(select auth.uid()) in (user_low, user_high)` **et**
  (`status <> 'blocked'` ou `blocked_by = (select auth.uid())`) — le bloqué ne voit pas le
  blocage. **Aucune** écriture directe : RPC §3.6.

### 2.12 `live_sessions` et `live_session_members` (nouvelles — mode stand)

`live_sessions` :

| Colonne | Type | Contraintes |
|---|---|---|
| `id` | uuid PK default `gen_random_uuid()` | topic Realtime `stand:<id>` |
| `owner_id` | uuid not null → `auth.users` cascade | |
| `code` | text not null | `^[A-HJ-NP-Z2-9]{6}$` (sans I, O, 0, 1) ; unique partiel `where status = 'open'` |
| `session_id` | text | id local de la session (souple, peut ne pas être synchronisée) |
| `track_name` | text | ≤ 80, affichage côté stand |
| `status` | text not null default `'open'` | `open/ended` |
| `max_members` | smallint not null default 5 | 1..10 |
| `created_at` | timestamptz | |
| `expires_at` | timestamptz not null default `now() + interval '12 hours'` | |
| `ended_at` | timestamptz | |

`live_session_members` : `live_session_id` uuid → `live_sessions` cascade, `user_id` uuid →
`auth.users` cascade, `joined_at` timestamptz ; PK `(live_session_id, user_id)` ; index `(user_id)`.

- Index `live_sessions` : `(owner_id)`, `(expires_at)`.
- RLS : `live_sessions` S si propriétaire ou membre ; `live_session_members` S si c'est sa
  ligne ou s'il est propriétaire de la session. **Aucune** écriture directe : RPC §3.7.
- Pas de table de messages (A5).

### 2.13 Tables internes (`private`)

| Table | Colonnes | Usage |
|---|---|---|
| `rate_limits` | `user_id` uuid → users cascade, `action` text, `window_start` timestamptz, `hits` int ; PK `(user_id, action, window_start)` | `private.hit_rate_limit(action, max, window)` → exception `rate_limited` |
| `storage_deletions` | `id` bigserial, `bucket` text, `path` text, `reason` text, `created_at`, `attempts` int, `last_error` text ; unique `(bucket, path)` | file traitée par `storage-gc` (on ne supprime **jamais** un fichier par `delete from storage.objects`) |
| `usage_snapshots` | `taken_at`, `db_bytes`, `storage_bytes`, `objects`, `users`, `sessions` | alertes de quota (`ops`) |

---

## 3. Fonctions

Toutes : `set search_path = ''`. « def. » = `security definer`, « inv. » = `security invoker`.
Exposées = dans `public`, `execute` à `authenticated`.

### 3.1 Utilitaires (`private`)

| Fonction | Rôle |
|---|---|
| `try_num(text) → numeric`, `try_uuid(text) → uuid`, `try_int(text) → int` | conversions sûres (NULL si illisible), `immutable` |
| `now_ms() → bigint` | `(extract(epoch from now()) * 1000)::bigint` |
| `line_from_gate(jsonb) → geography`, `multiline_from_gates(jsonb) → geography`, `line_from_points(jsonb) → geography` | construction PostGIS qualifiée (`extensions.st_makeline`, `st_setsrid`, cast `extensions.geography`) |
| `touch_server_updated_at()`, `set_updated_at()`, `*_derive()`, `*_tombstone()`, `enforce_quota()` | triggers |
| `hit_rate_limit(action text, max int, window interval)` | def. ; incrémente, lève `rate_limited` |
| `is_uuid_text(text) → boolean` | regex §1.3 |
| `can_access_stand(topic text) → boolean` | def. stable ; utilisée par les politiques Realtime |
| `session_accepts_trace(object_name text) → boolean`, `trace_quota_ok() → boolean` | def. stable ; utilisées par les politiques Storage |
| `apply_change(entity, id, payload, updated_at, deleted_at, legacy boolean) → text` | **inv.** ; cœur de la synchro, renvoie `applied` / `stale` |

### 3.2 Synchronisation

**`public.sync_push(p_changes jsonb) → jsonb`** — inv.

- Entrée : tableau ≤ 100 éléments (≤ 1 Mo) de
  `{ "entity", "id", "updated_at", "deleted_at", "payload" }`.
  Entités : `profile`, `track`, `kart`, `session`, `device`, `setup_preset`.
- Payloads (camelCase, comme l'app) : `profile` = `PilotProfile` + `units` + `language` ;
  `track` = `Track` ; `kart` = `Kart` ; `session` =
  `{ trackId, startedAt, summary, laps: Lap[], deviceId?, gps?: { rateHz, quality, hAccMedianM } }` ;
  `device` = `{ serial, name, hwRev, fwVersion, protocolVersion, features, lastSeenAt }` ;
  `setup_preset` = `{ name, kartId, values }`. Tombe : `payload` ignoré.
- Par élément, dans une sous-transaction (`begin … exception`) : validation (UUID, `updated_at`
  > 0 et ≤ `now_ms() + 86 400 000`, tailles), puis `apply_change` ; LWW strict
  (`on conflict … do update … where t.updated_at < excluded.updated_at`). Session appliquée et
  vivante ⇒ remplacement des `laps` (et `setups` legacy). Une session v2 **ne touche jamais**
  `fixes_gz`/`imu_gz`/`trace_*`.
- Sortie : `[{ "entity", "id", "status": "applied"|"stale"|"rejected", "server_updated_at"?,
  "error"?: "invalid"|"clock_skew"|"quota_exceeded"|"too_large"|"unknown_entity" }]`.
  `stale` = le serveur a une version égale ou plus récente ⇒ le client acquitte, le pull
  apportera la bonne version. Rejouer un lot est sans effet.

**`public.sync_pull(p_cursors jsonb, p_limit int default 500) → jsonb`** — inv., stable.

- `p_cursors` : `{ "<entity>": { "at": timestamptz, "id": text } | null }`.
- Ordre des entités : `profile, device, track, kart, setup_preset, session` ; au plus `p_limit`
  (≤ 1 000) lignes au total ; par entité `(server_updated_at, id) > curseur` **et**
  `server_updated_at <= now() - interval '10 seconds'`, tri `(server_updated_at, id)`.
- Sortie : `{ "changes": [ { "entity", "id", "updated_at", "deleted_at", "server_updated_at",
  "data" } ], "cursors": {…}, "has_more": bool, "reset_required": bool }`. `data` : objet canonique
  (`Track`, `Kart`, profil, device, preset) ; session =
  `{ trackId, startedAt, summary, laps: Lap[], deviceId, gps, trace: { path, sha256, bytes,
  fixCount, imuCount, format } | null }`. Les colonnes legacy ne sont jamais renvoyées.
- `reset_required = true` si un curseur est antérieur à `now() - interval '30 days'`.

**`public.attach_trace(p_session_id text, p_sha256 text, p_bytes int, p_fix_count int,
p_imu_count int default 0, p_format text default 'ckt1') → timestamptz`** — def.

- Vérifie : session propre et vivante ; objet `traces/<uid>/<id>.ckt` présent dans
  `storage.objects` avec `metadata->>'size' = p_bytes` ; `p_sha256` 64 hex ; format `ckt1`.
- Écrit `trace_*` (le trigger met `server_updated_at` à jour ⇒ les autres appareils voient la
  trace ; `updated_at` client **inchangé** : ce n'est pas une édition LWW). Nouveau SHA ⇒
  vérifications de la session supprimées. Renvoie `server_updated_at`.
- Erreurs : `not_found`, `trace_missing`, `size_mismatch`, `invalid`.

**`public.sync_upsert(…)`** (v1) — redéfinie, même signature et même résultat booléen :
`apply_change(…, legacy => true)` (accepte `fixesGz`/`imuGz`, ids texte ≤ 64, pas de garde
d'horloge). **`public.touch_server_updated_at()`** redéfinie avec `clock_timestamp()`.

### 3.3 Circuits

**`public.nearest_tracks(p_lat double precision, p_lon double precision, p_radius_m int default 3000)`**
→ `table(kind text, id text, public_track_id uuid, name text, country text, city text, status text, distance_m double precision)` — inv., stable.

- Valide `lat ∈ [-90, 90]`, `lon ∈ [-180, 180]`, `radius ∈ [1, 50 000]` (`invalid` sinon).
- Candidats : circuits **propres** vivants (`kind = 'own'`) et `public_tracks` lisibles
  (`kind = 'public'`), filtrés par `extensions.st_dwithin(anchor, p, r) or st_dwithin(outline, p, r)`
  (index GIST) ; distance = minimum des distances à `anchor` et `outline` (même règle que
  `timing-core.detectTrack`). Un public déjà lié à un circuit propre (`public_track_id`) n'est
  renvoyé qu'une fois (`own`). Tri par distance, 20 résultats max.

**`public.publish_track(p_track_id text) → jsonb`** — def.

- Circuit propre vivant avec `start_line`, `length_m` 150..5 000 ; `hit_rate_limit('publish_track', 5, '1 day')`.
- Doublon : un `public_tracks` non `hidden` dont `start_line` est à ≤ 30 m ⇒
  `{ "public_track_id": <existant>, "status": "duplicate" }`. Sinon insertion (`status 'public'`,
  `track` jsonb construit) ⇒ `{ …, "status": "created" }`.
- Ne modifie **pas** la ligne `tracks` : le client met `publicTrackId` dans son `Track` et
  synchronise (le modèle LWW reste propre).

### 3.4 Profil

| Fonction (def.) | Règles | Erreurs |
|---|---|---|
| `set_username(p_username text) → text` | regex §2.1, noms réservés (`admin`, `support`, `moderator`, `chrono`, `kartbox`, `system`), 10/jour | `invalid_username`, `username_taken`, `rate_limited` |
| `set_profile_visibility(p_public boolean) → boolean` | `true` exige un pseudo | `username_required` |
| `set_avatar(p_path text) → text` | `NULL` = retirer ; sinon chemin propre conforme et objet existant ; l'ancien fichier va dans `storage_deletions` | `invalid`, `not_found` |
| `search_public_profiles(p_prefix text, p_limit int default 20)` → `(username, avatar_path)` | profils publics, préfixe ≥ 3, insensible à la casse, 60/min | `invalid`, `rate_limited` |

### 3.5 Classements

**`public.get_leaderboard(p_track uuid, p_scope text default 'all', p_period text default 'all',
p_kart_type text default null, p_limit int default 50, p_offset int default 0)`**
→ `table(rank int, username text, time_ms int, kart_type text, driven_at timestamptz, is_me boolean, is_friend boolean)` — def., stable.

- Source : `private.leaderboard_best` ; `period = 'month'` ⇒ mois courant (`Europe/Paris`) ;
  `kart_type` NULL = tous (minimum par pilote).
- `scope = 'all'` : pilotes avec `is_public` **et** pseudo. `scope = 'friends'` : amis acceptés
  + soi. Toujours exclus : pilotes qui ont bloqué l'appelant ou qu'il a bloqués.
- **Pseudo uniquement** (pas de prénom, pas d'avatar, pas d'`user_id`). Rang dense sur le temps,
  égalité départagée par `driven_at`. La ligne de l'appelant est ajoutée en fin de page si elle
  n'y est pas (`is_me`). `p_limit ≤ 100`.

**`public.get_rental_kart_ranking(p_track uuid, p_period text default 'all')`**
→ `table(rental_number text, drivers int, laps int, best_time_ms int, median_best_ms int)` — def., stable.

- Tours `verified` du centre avec `rental_number` non NULL (tous profils, A12) ; par numéro :
  pilotes distincts, tours, meilleur temps, médiane des meilleurs tours par pilote ;
  **`having count(distinct user_id) >= 3`** ; tri par `median_best_ms`.

**`private.record_verifications(p_user uuid, p_session text, p_rows jsonb)`** — def., `execute`
à **aucun** rôle client (appelée par `verify-lap` avec la clé secrète) : remplace les vérifications
de la session en une transaction.

**`private.rebuild_leaderboard()`** — cron.

### 3.6 Amis (def., `hit_rate_limit` sur les demandes : 20/jour)

| Fonction | Effet | Erreurs |
|---|---|---|
| `request_friend(p_username text) → text` | crée `pending` ; si l'autre avait déjà demandé ⇒ `accepted` | `not_found` (aussi si bloqué, sans le révéler), `already_friends`, `self` |
| `respond_friend_request(p_user uuid, p_accept boolean)` | destinataire seulement ; refus = suppression de la ligne | `not_found` |
| `remove_friend(p_user uuid)` | supprime la ligne (pas si bloqué par l'autre) | |
| `block_user(p_user uuid)` | `blocked`, `blocked_by = moi` ; retire l'autre de mes sessions en direct | |
| `unblock_user(p_user uuid)` | si `blocked_by = moi` : suppression de la ligne | |
| `list_friends()` → `(user_id, username, avatar_path, status, direction, since)` | `direction` : `incoming/outgoing/mutual` ; mes blocages listés, jamais ceux des autres | |

### 3.7 Mode stand

| Fonction (def.) | Effet | Erreurs |
|---|---|---|
| `create_live_session(p_session_id text default null, p_track_name text default null)` → `(id, code, topic, expires_at)` | termine mes sessions ouvertes, crée un code unique (réessai sur collision) ; 10/jour | `rate_limited` |
| `join_live_session(p_code text)` → `(id, topic, owner_username, track_name, expires_at)` | ouverte, non expirée, non pleine, pas de blocage entre les deux ; **10 échecs/heure** (anti force brute) | `not_found` (unique pour inexistant/expiré/bloqué), `full`, `rate_limited` |
| `leave_live_session(p_id uuid)` | supprime ma ligne de membre | |
| `end_live_session(p_id uuid)` | propriétaire : `ended`, `ended_at` | `not_found` |
| `kick_live_member(p_id uuid, p_user uuid)` | propriétaire : supprime le membre | `not_found` |

**Politiques Realtime** (migration `*_realtime_*`, `api`), sans toucher à la RLS de la table :

```sql
create policy "stand: receive" on realtime.messages for select to authenticated
  using (realtime.messages.extension in ('broadcast', 'presence')
         and (select private.can_access_stand((select realtime.topic()))));
create policy "stand: send" on realtime.messages for insert to authenticated
  with check (realtime.messages.extension in ('broadcast', 'presence')
              and (select private.can_access_stand((select realtime.topic()))));
```

`can_access_stand(topic)` : `topic` de forme `stand:<uuid>` (conversion sûre), session `open`,
`expires_at > now()`, appelant propriétaire ou membre. Messages (JSON, clés courtes, ≤ 200 o) :

| Événement | Sens | Payload |
|---|---|---|
| `state` | pilote → stand | `{ n, el, last, best, run }` (tour en cours, écoulé ms, dernier, meilleur, en piste) |
| `lap` | pilote → stand | `{ n, ms, s: [ms…], b: bool, d: ms\|null }` |
| `msg` | stand → pilote | `{ id, c: "BOX"\|"PLUS2"\|"PUSH"\|"SLOW"\|"OK"\|"LAST"\|"TXT", t?: ≤ 20 car. }` |
| `ack` | pilote → stand | `{ id }` |
| `hello` | stand → pilote | `{}` (demande un `state`) |
| `end` | pilote → stand | `{}` |

### 3.8 Suppression de compte

- **`public.delete_my_account()`** (v1, redéfinie, def.) : met en file dans
  `private.storage_deletions` tous les objets de `traces/<uid>/` et `avatars/<uid>/`, puis
  `delete from auth.users where id = uid` (cascade : toutes les tables §2 ; `public_tracks.created_by`
  ⇒ NULL). Gardée pour les clients v1.
- **Edge Function `delete-account`** (v2, `api`) : supprime d'abord les fichiers par l'API
  Storage (clé secrète), puis l'utilisateur (`auth.admin.deleteUser`), puis **vérifie** (zéro
  ligne pour `uid` dans chaque table, zéro objet sous les deux préfixes) et renvoie ce
  récapitulatif. Idempotente.

---

## 4. Storage (migration `*_storage_*`, `api`)

| Bucket | Public | `file_size_limit` | `allowed_mime_types` | Chemin |
|---|---|---|---|---|
| `traces` | non | 5 Mo | `application/octet-stream` | `<user_id>/<session_id>.ckt` |
| `avatars` | oui (lecture par URL publique) | 512 Ko | `image/webp`, `image/jpeg`, `image/png` | `<user_id>/<uuid>.(webp\|jpg\|png)` (nom aléatoire : URL non devinable) |

Politiques sur `storage.objects` (`to authenticated`, `dossier propre` =
`(storage.foldername(name))[1] = (select auth.uid()::text)`) :

- `traces` : S et D dossier propre ; I et U dossier propre **et** nom conforme
  (`^[0-9a-f-]{36}/[0-9a-f-]{36}\.ckt$`) **et** `private.session_accepts_trace(name)` (session
  propre vivante) **et** `private.trace_quota_ok()` (somme des tailles < 100 Mo ; dépassement
  maximal d'un fichier). L'envoi avec `upsert` exige S + I + U.
- `avatars` : I/U/D dossier propre et nom conforme ; S (liste) dossier propre seulement.
- Jamais de `delete from storage.objects` en SQL : la file `private.storage_deletions` est
  traitée par `storage-gc` via l'API.

---

## 5. Cron (migration `*_cron_*`, `api`)

| Job | Planification (UTC) | Action |
|---|---|---|
| `purge-tombstones` | `15 3 * * *` | `private.purge_tombstones(30)` : supprime les lignes `deleted_at < now_ms() - 30 j` de `tracks, karts, sessions, devices, setup_presets` (cascade) |
| `storage-gc` | `7 * * * *` | `net.http_post` → Edge Function `storage-gc` (clé secrète lue dans Vault) : traite `storage_deletions` |
| `storage-orphans` | `30 3 * * *` | `storage-gc` mode `orphans` : objets > 24 h sans session vivante (`traces`) ou ≠ `avatar_path` (`avatars`) |
| `live-sessions-expire` | `*/15 * * * *` | `ended` si expirée ; suppression des lignes terminées depuis 7 jours |
| `leaderboard-rebuild` | `45 3 * * *` | `private.rebuild_leaderboard()` |
| `housekeeping` | `0 4 * * *` | `rate_limits` > 2 j, vérifications `rejected` > 90 j, `cron.job_run_details` > 7 j, relevé `usage_snapshots` |

Chaque job < 10 min, ≤ 8 simultanés, transactions courtes sur les tables synchronisées.

---

## 6. Correspondance des champs

### 6.1 Circuit — `Track`

| timing-core | SQLite `tracks` | Postgres `tracks` | Unité |
|---|---|---|---|
| `id` | `id` | `id` text | UUID |
| `name` / `country` / `city` | idem | `data.*` → `name` / `country` / `city` | |
| `start {a, b}` | `start_json` | `data.start` → `start_line` | degrés |
| `direction` | `direction` | `data.direction` → `direction` | -1/0/1 |
| `splits[]` | `splits_json` | `data.splits` → `split_lines` (ordre conservé) | |
| `outline[]` | `outline_json` | `data.outline` → `outline`, `anchor` | |
| `lengthM` | `length_m` | `data.lengthM` → `length_m` | m |
| `source` | `source` | `data.source` → `source` | |
| `createdAt` | `created_at` | `data.createdAt` | ms |
| `updatedAt` | `updated_at` | `updated_at` (LWW) | ms |
| `publicTrackId` (**nouveau, optionnel**) | `public_track_id` (**SQLite v3**) | `data.publicTrackId` → `public_track_id` | UUID |

### 6.2 Session — `SessionSummary`

| timing-core | SQLite `sessions` | Postgres `sessions` | Unité |
|---|---|---|---|
| `id` | `id` | `id` | UUID |
| `trackId` | `track_id` | `track_id` + `summary.trackId` | |
| `startedAt` | `started_at` | `started_at` bigint, `started_on` timestamptz | ms epoch |
| `endedAt` | `ended_at` | `summary.endedAt` → `ended_at` | ms epoch |
| `source` | `source` | → `source` | |
| `lapCount` | `lap_count` | → `lap_count` | |
| `bestLapMs` | `best_lap_ms` REAL | → `best_lap_ms` int | ms |
| `theoreticalBestMs` | `theoretical_best_ms` REAL | → `theoretical_best_ms` int | ms |
| `consistency` | `consistency` | → `consistency` | 0..100 |
| `setup` (`SetupNotes`) | `setup_json` | → `setup`, `kart_id`, `weather`, `air_temp_c`, `track_temp_c`, `notes` | bar, °C |
| `name` | `name` | → `name` | |
| (local) | `updated_at` | `updated_at` | ms |
| (payload v2) | `device_id` (**v3**) | `device_id` | |
| (payload v2) | — (mesuré par `LocationHub`, **v3** `gps_rate_hz`, `gps_quality`, `gps_hacc_median_m`) | idem | Hz, m |
| points GPS / IMU | tables `fixes`, `imu` | **Storage** `traces/<uid>/<id>.ckt` + `trace_*` | §6.4 |
| (local) | **v3** table `sync_traces(session_id, sha256, bytes, state, attempts, uploaded_at)` | — | remplace `sync_uploaded.fixes` |

### 6.3 Tour — `Lap`

| timing-core | SQLite `laps` | Postgres `laps` | Unité |
|---|---|---|---|
| `n` | `n` | `n` (PK) | |
| `startT` / `endT` | `start_t` / `end_t` | `data.*` → `start_t` / `end_t` | ms (horloge de session) |
| `timeMs` | `time_ms` REAL | `data.timeMs` (flottant) → `time_ms` int | ms |
| `distanceM` | `distance_m` | → `distance_m` | m |
| `sectorMs[]` | `sector_json` | → `sector_ms` int[] | ms |
| `maxSpeed` / `minSpeed` | `max_speed` / `min_speed` | → idem | m/s |
| `valid` | `valid` 0/1 | → `valid` boolean | |
| `fixRange` | `fix_start`, `fix_end` | → `fix_start`, `fix_end` | index de point |

### 6.4 Point GPS / IMU — trace `CKT1`

| timing-core | SQLite | CKT1 (varint zigzag des deltas, colonnes, gzip) |
|---|---|---|
| `GpsFix.t` | `fixes.t` REAL | 0,1 ms |
| `lat` / `lon` | REAL | 1e-7 ° |
| `speed` | REAL m/s | cm/s (+1, 0 = null) |
| `heading` | REAL ° | 0,01 ° (+1) |
| `hAcc` | `hacc` m | dm (+1) |
| `alt` | m | dm (+1) |
| `sats` / `fixType` | INTEGER | u8 (+1) |
| `source` | TEXT | 0 kartbox, 1 phone, 2 replay |
| `ImuSample.t` | `imu.t` | 0,1 ms |
| `ax ay az` | G | mG |
| `gx gy gz` | °/s | 0,1 °/s (+1) |

### 6.5 Kart, profil, boîtier

| Source app | SQLite | Postgres |
|---|---|---|
| `Kart.id/name/chassis/engine/notes/createdAt` | `karts.*` | `karts.data` → `name` |
| `Kart.kind/kartType/rentalNumber/centerTrackId` (**nouveaux, optionnels**) | **v3** `kind`, `kart_type`, `rental_number`, `center_track_id` | `data.*` → `kind`, `kart_type`, `rental_number`, `center_track_id` |
| `PilotProfile.firstName/level/kartType/category/updatedAt` + `units` | store `settings` | `profiles.first_name/level/kart_type/category/updated_at/units` |
| réglage `language` | store `settings` | `profiles.language` |
| pseudo, profil public, avatar | écran Compte (en ligne) | `profiles.username/is_public/avatar_path` (RPC) |
| `InfoFrame.protoVer/fw/hwRev/features` + numéro | **v3** table `devices` | `devices.protocol_version/fw_version/hw_rev/features/serial` |

---

## 7. Plan des migrations (nouvelles, horodatage réel)

| Ordre | Fichier | Propriétaire | Contenu |
|---|---|---|---|
| 1 | `…_v2_foundation.sql` | db | `postgis`/`pg_cron`/`pg_net` dans `extensions`, schéma `private` + droits, utilitaires §3.1, `touch_server_updated_at` redéfinie, `rate_limits`, `storage_deletions`, `usage_snapshots` |
| 2 | `…_v2_sync_tables.sql` | db | colonnes ajoutées/dérivées (§2.1-2.8), contraintes `not valid`, triggers derive/tombe/quota, nouveaux index curseur (et suppression des anciens), suppression des politiques D v1, privilèges de colonnes, `devices`, `setup_presets` |
| 3 | `…_v2_tracks_catalog.sql` | db | `public_tracks`, `nearest_tracks`, `publish_track` |
| 4 | `…_v2_sync_api.sql` | db | `apply_change`, `sync_push`, `sync_pull`, `attach_trace`, `sync_upsert` et `delete_my_account` redéfinies |
| 5 | `…_storage_buckets.sql` | api | buckets, politiques, `session_accepts_trace`, `trace_quota_ok` |
| 6 | `…_v2_social.sql` | db | pseudo/visibilité/avatar RPC, `friendships` + RPC |
| 7 | `…_v2_leaderboards.sql` | db | `lap_verifications`, `leaderboard_best`, `record_verifications`, `get_leaderboard`, `get_rental_kart_ranking`, `rebuild_leaderboard` |
| 8 | `…_v2_stand.sql` | db | `live_sessions`, `live_session_members`, RPC, `can_access_stand` |
| 9 | `…_realtime_stand.sql` | api | politiques `realtime.messages` |
| 10 | `…_cron_jobs.sql` | api | jobs §5 (secret dans Vault, jamais en clair dans la migration) |

Plus tard (pas dans cette mission) : `…_drop_legacy_traces.sql` quand `ops` constate qu'aucun
client v1 ne synchronise plus (`fixes_gz`, `imu_gz`, puis `setups`).

Paquets partagés à créer : `packages/trace-format` (codage/décodage `CKT1`, utilisé par l'app et
`verify-lap`/`export-data` ; propriétaire proposé : `api`, relu par `client`) ; `packages/db-types`
(généré, `db`). `verify-lap` importe `packages/timing-core` : `api` vérifie que
`supabase functions deploy` embarque bien un import hors de `supabase/functions` ; sinon copie
générée dans `supabase/functions/_shared/` contrôlée par la CI.

---

## 8. Tests attendus (pgTAP, harnais PGlite + CI)

- Pour **chaque** table de `public` et chaque bucket : B ne lit, n'insère comme A, ne modifie
  ni ne supprime les lignes/objets de A ; `anon` n'obtient rien ; RLS activée partout
  (`select … from pg_tables where rowsecurity = false` vide pour `public`).
- `sync_upsert` v1 : tous les tests de `supabase/tests/rls.test.mjs` restent verts.
- `sync_push` : idempotence (même lot deux fois), LWW (plus ancien ⇒ `stale`), égalité ⇒
  `stale`, `clock_skew`, élément invalide isolé dans un lot, tombe ⇒ contenu effacé + fichier en
  file, quotas. `sync_pull` : pagination par curseur sans trou ni doublon, fenêtre de 10 s,
  `reset_required`.
- Colonnes dérivées : JSON illisible ⇒ NULL sans erreur ; `time_ms` arrondi ; géométries.
- Privilèges de colonnes : `update profiles set is_public = true` direct refusé ;
  `update sessions set trace_sha256 = …` refusé ; insertion directe dans `lap_verifications` refusée.
- `nearest_tracks` : ordre par distance, rayon, dédoublonnage own/public.
- Classements : profil privé absent de `all`, présent pour ses amis ; bloqué absent ;
  k-anonymat des karts de location (2 pilotes ⇒ absent, 3 ⇒ présent).
- Stand : non-membre refusé sur `stand:<id>` ; expiré/terminé refusé ; code faux limité.
- Suppression de compte : plus aucune ligne pour l'utilisateur dans aucune table,
  `public_tracks.created_by` NULL, fichiers en file.
