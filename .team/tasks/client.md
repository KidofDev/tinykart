# Tâches — client

- [ ] **K1 — Audit de l'existant** (court) : ce que font déjà `services/auth` et `services/sync` face à `docs/backend/DATA_MODEL.md` et `MISSION.md` phase 3 ; liste des écarts dans ton compte-rendu. Puis client Supabase unique : session dans `expo-secure-store` (LargeSecureStore si > 2048 octets), `autoRefreshToken`, `startAutoRefresh`/`stopAutoRefresh` sur `AppState`, `detectSessionInUrl: false`.
- [ ] **K2 — AuthService** branché sur le vrai backend (e-mail + mot de passe, Google natif, Apple iOS avec nonce), jetons expirés et erreurs réseau gérés.
- [ ] **K3 — SyncService hors ligne d'abord** selon le contrat de `db` : file locale persistante, envoi par lots idempotent, pull par curseur, dernier modifié gagne, tombstones, envoi des traces compressées en arrière-plan avec reprise et option « Wi-Fi uniquement », état discret synchronisé / en attente / erreur. Tests avec un faux backend.
- [ ] **K4 — Import des sessions locales** à la création du compte (progression), suppression du compte (Edge Function `delete-account`), export des données (`export-data`), profil public oui/non, pseudo.
- [ ] **K5 — Phase 5 (après B6/A8)** : classements par circuit et des karts de location, mode stand (partage par code/lien, écran invité, messages courts affichés en grand sur le Live du pilote), amis.
