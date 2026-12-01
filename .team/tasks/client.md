# Tâches — client

- [ ] **K1 — Audit de l'existant** (court) : ce que font déjà `services/auth` et `services/sync` face à `docs/backend/DATA_MODEL.md` et `MISSION.md` phase 3 ; liste des écarts dans ton compte-rendu. Puis client Supabase unique : session dans `expo-secure-store` (LargeSecureStore si > 2048 octets), `autoRefreshToken`, `startAutoRefresh`/`stopAutoRefresh` sur `AppState`, `detectSessionInUrl: false`.
- [ ] **K2 — AuthService** branché sur le vrai backend (e-mail + mot de passe, Google natif, Apple iOS avec nonce), jetons expirés et erreurs réseau gérés.
- [ ] **K3 — SyncService hors ligne d'abord** selon le contrat de `db` : file locale persistante, envoi par lots idempotent, pull par curseur, dernier modifié gagne, tombstones, envoi des traces compressées en arrière-plan avec reprise et option « Wi-Fi uniquement », état discret synchronisé / en attente / erreur. Tests avec un faux backend.
- [ ] **K4 — Import des sessions locales** à la création du compte (progression), suppression du compte (Edge Function `delete-account`), export des données (`export-data`), profil public oui/non, pseudo.
- [ ] **K5 — Phase 5 (après B6/A8)** : classements par circuit et des karts de location, mode stand (partage par code/lien, écran invité, messages courts affichés en grand sur le Live du pilote), amis.

**Précisions (DATA_MODEL §0, §6, ARCHITECTURE)** : `uuidv7()` pour les nouveaux objets (les id v4 existants restent valides), migration SQLite v3 (colonnes §6), `sync_push` / `sync_pull` par lots (contrat SQL de `db`, migration 4 — code d'abord contre DATA_MODEL §3 avec un faux backend), traces au format `CKT1` via `@chrono/trace-format` (livré par `api`, A0) envoyées dans le bucket `traces` puis `attach_trace`. Nouveaux champs optionnels du contrat déjà dans `types.ts` : `Track.publicTrackId`, `Kart.kind/kartType/rentalNumber/centerTrackId`.

## Compte-rendu K1 (client)
STATUS: DONE
TASK: K1
CHANGED: app/src/lib/uuidv7.ts (+test), app/src/services/registry.ts (newId = uuidv7), app/src/services/auth/client.ts (repli EXPO_PUBLIC_SUPABASE_ANON_KEY) (+test env)
TESTS: ok (tsc, lint 0 warning, jest auth + lib : 74)
NOTE: client Supabase unique, session chunkée dans SecureStore (≤1800 o, équivalent LargeSecureStore), autoRefresh/AppState, detectSessionInUrl false : déjà en place.

Écarts restants (audit) :
- Synchro = v1 (`sync_upsert` unitaire, pull par table, traces gzip+base64 dans `sessions.fixes_gz`). À passer à `sync_push`/`sync_pull` par lots, traces CKT1 via Storage + `attach_trace` (K3) — dépend de la migration 4 de `db` et de `@chrono/trace-format` (api A0), pas encore sur leurs branches.
- Migration SQLite v3 (devices, sync_traces, sessions.device_id/gps_*) et remappage des ids non-UUID : K3.
- `deleteAccount` appelle le RPC v1 ; l'Edge Function `delete-account` (api) et `export-data` : K4.
- Entités v2 absentes du moteur : device, setup_preset.

## Compte-rendu K2 (client)
STATUS: DONE
TASK: K2
CHANGED: aucun (déjà conforme depuis la mission « improve » ; clé anon en repli ajoutée en K1)
TESTS: ok (auth.test + auth.qa.test : e-mail, magic link, reset, Google natif, Apple + nonce SHA-256, jetons expirés → signedOut, erreurs réseau → AuthError('network'), déconnexion sans réseau)
NOTE: rien à ajouter sans projet distant réel ; test réel contre un vrai projet = à faire par l'utilisateur (clés + fournisseurs Google/Apple).
