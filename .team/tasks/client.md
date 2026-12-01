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

## Compte-rendu K3 (client)
STATUS: DONE
TASK: K3
CHANGED: app/src/services/sync/{engine,backend,local,traces,index}.ts, README.md, __tests__/sync.test.ts ; app/src/data/schema.ts (migration SQLite v3 : table sync_traces) ; app/package.json (+@chrono/trace-format)
TESTS: ok — tsc, lint 0 warning, jest 626 (24 de synchro dont 7 nouveaux), `npm run ci` racine vert (pgTAP 297, gen:check). Branche : backend fusionné dans team/client.
NOTE: moteur v2 contre un faux serveur calqué sur DATA_MODEL §3.2 : sync_push par lots ≤100 (repli élément par élément), sync_pull multi-entités + curseurs + reset_required, traces CKT1 via Storage + attach_trace (reprise, SHA-256, 5 essais, Wi-Fi seulement). Jamais testé contre un vrai Postgres/Storage.

À savoir :
- Le node_modules de mon worktree n'avait pas @chrono/trace-format ni @chrono/db-types (seul le dépôt principal était à jour) : j'ai ajouté les 2 jonctions manquantes à la main, sans installer. Un `npm install` dans le worktree les recréerait.
- « Wi-Fi seulement » : l'option existe (`setWifiOnly`) mais `host.isUnmetered` n'est pas branché faute de dépendance. BLOCKED (pour le lead) : `npx expo install expo-network` puis implémenter `isUnmetered` dans `sync/index.ts` (NetworkStateType.CELLULAR → false). Sans ça, l'option est sans effet. UI de l'option : K4.
- Non fait (reporté) : entités `device` et `setup_preset` (ignorées au pull), remappage des ids non-UUID avant 1er envoi (le serveur les rejette `invalid` → abandonnés de la file ; ids réels de l'app = UUID, seuls des fichiers importés d'ailleurs seraient touchés), `sessions.device_id`/`gps_*`.
- Bug connu inchangé (it.failing existant) : un élément refusé 5 fois reste « en attente » sans erreur visible.

## Suite (lead, 2026-12-01) — `expo-network` est installé, backend contient B6 (social, classements, stand) et `@chrono/stand-protocol`
- [ ] **K3bis** : `isUnmetered` branché sur `expo-network` ; entités `device` et `setup_preset` dans le moteur ; un élément refusé définitivement (5 échecs ou `invalid`) passe en **erreur visible** (statut de synchro « erreur » + détail dans l'écran de compte), plus jamais « en attente » silencieux — retire le `it.failing` correspondant.
- [ ] **K4** puis **K5** (voir plus haut). Mode stand : utilise `@chrono/stand-protocol` et `docs/backend/STAND.md`.

## Compte-rendu K3bis (client)
STATUS: DONE
TASK: K3bis
CHANGED: app/src/data/{schema,repos}.ts (migration v4 : devices, setup_presets, karts.kind/kart_type/rental_number/center_track_id, tracks.public_track_id, sync_outbox.last_error ; dépôts devices/setupPresets), services/contracts.ts (SyncEntity +device/setup_preset, SyncFailure, Device, SetupPreset), services/sync/{engine,local,backend,index}.ts, features/auth/{SyncFailures,AccountSection}.tsx, i18n sync.json fr/en, tests
TESTS: ok — tsc, lint 0, jest 629, test:static (testIDs + i18n), prettier
NOTE: isUnmetered = expo-network (type ≠ CELLULAR). Un élément refusé `invalid`/`unknown_entity` passe aussitôt en échec, les autres refus après 5 essais ; statut « erreur » (`sync:errors.rejected`) + liste dans l'écran Compte avec Réessayer / Ignorer ; une nouvelle modification de l'élément le remet en file. `it.failing` remplacé par de vrais tests. Wi-Fi seulement : interrupteur dans l'écran Compte. Non testé : `isUnmetered` sur appareil réel.

## K3ter (lead, 2026-12-01) — suite de l'audit (S10)
- [ ] `secure_password_change = true` : le changement de mot de passe depuis l'app doit appeler `supabase.auth.reauthenticate()` (code envoyé par e-mail) puis `updateUser({ password, nonce })` ; écran avec saisie du code, FR/EN, erreurs propres, tests. À faire avec K4.

## Compte-rendu K4 + K3ter (client)
STATUS: DONE
TASK: K4, K3ter
CHANGED: services/auth/{supabase,errors,index}.ts + contracts.ts (AuthService.reauthenticate, updatePassword(pw, nonce), codes invalidCode/reauthRequired) ; services/sync/backend.ts (export via `export-data`, repli sur les tables si 404) ; services/cloud/{api,index}.ts (nouveau : profil, circuits, classements, karts de location, amis, stand — RPC de DATA_MODEL §3.3-3.7) ; features/auth/{PublicProfile,AccountScreens,AccountSection}.tsx ; i18n auth + nouveau namespace `cloud` (fr/en) ; tests
TESTS: ok — tsc, lint 0, jest 652 (49 suites), test:static, prettier
NOTE: K4 — suppression = Edge Function `delete-account` {confirm:true} (repli RPC `delete_my_account` si 404 ; en cas d'échec la session est conservée), export = `export-data` {traceLinks:true}, pseudo (3-20 car., erreurs username_taken / invalid_username / rate_limited traduites) + interrupteur « profil public » (verrouillé sans pseudo). L'import des sessions locales avec progression existait (ImportFlow), il envoie maintenant aussi devices/réglages. K3ter — écran « changer le mot de passe » en 2 étapes : envoi du code (`reauthenticate()`), puis code à 6 chiffres + nouveau mot de passe (`updateUser({password, nonce})`) ; un lien de récupération n'exige pas de code. `supabase/config.toml` (ops) a encore `secure_password_change = false` : à passer à true pour que l'étape soit imposée côté serveur. Non testé contre un vrai projet.

## Compte-rendu K5 (client)
STATUS: DONE
TASK: K5
CHANGED: app/src/services/stand/{channel,pilot,guest,sharing,index}.ts (+tests) ; app/src/features/stand/{StandScreen,WatchScreen,StandCommandBanner}.tsx ; app/src/features/community/{LeaderboardScreen,FriendsScreen,TrackCommunity,CommunitySection,RentalKartFields}.tsx ; routes app/src/app/{stand/index,stand/watch,stand/join,friends,leaderboard/[trackId]}.tsx ; LiveScreen (bandeau), SettingsScreen (section Communauté), TrackDetailScreen (classement / publication), KartsScreen (kart de location), i18n namespace `cloud` ; app/package.json (+@chrono/stand-protocol)
TESTS: ok — tsc, lint 0, jest 678 (53 suites), `npm run ci` racine vert (pgTAP 471 tests, gen:check)
NOTE: stand = Realtime Broadcast privé `stand:<id>` via @chrono/stand-protocol : le pilote partage un code (valable 12 h) + lien `chronokart://stand/join?code=…`, le stand voit tour en cours / dernier / meilleur / tours, envoie BOX, +2, Pousse, Ralentis, OK, Dernier tour ou un texte ≤ 20 car. ; limite 1 consigne / 2 s, renvoi toutes les 5 s (3 envois) jusqu'à l'accusé, « non reçu » sinon ; affichage grisé après 6 s sans état ; côté pilote consigne dédoublonnée + accusée + affichée en grand sur le Live 8 s avec vibration ; aucun état émis tant que personne n'est présent (présence Realtime) ; reconnexion 1-2-4-8-15 s avec jeton rafraîchi, « accès retiré » après 3 refus. Le chrono ne dépend jamais du réseau. Classements : tous / amis × toujours / ce mois, pseudo seul, ligne du joueur ajoutée ; karts de location : classement par numéro (≥ 3 pilotes, côté serveur). Un circuit doit d'abord être publié au catalogue (bouton dans le détail du circuit) ; le lien est stocké dans `Track.publicTrackId` et synchronisé. Amis : demandes par pseudo, accepter/refuser/retirer/bloquer/débloquer. Tout est masqué sans backend ni compte.
LIMITES / À FAIRE PAR L'UTILISATEUR :
- Jamais testé avec un vrai Realtime : les politiques `realtime.messages` (migration `*_realtime_*`, agent api — STAND.md §6) doivent être déployées, et « Allow public access » désactivé dans les réglages Realtime du projet.
- Le sélecteur de centre d'un kart de location ne propose que MES circuits déjà publiés (pas de recherche dans le catalogue, `nearest_tracks` est câblé côté service mais sans écran).
- Pas d'avatars (set_avatar câblé dans le service seulement), pas de recherche de profils publics à l'écran (service `friends.search` prêt).
- Pas de test sur appareil : lien profond du stand, vibration, partage natif.
- Le test d'ouverture des écrans en jest ne couvre pas les routes expo-router elles-mêmes.

## K6 — revalidation de sécurité (lead, 2026-12-01) — détails `docs/backend/SECURITY.md` (verdict final)
- [ ] **A1 IMPORTANT** : un lien `chronokart://account/…` piégé peut connecter la victime au compte de l'attaquant (`app/src/services/auth/supabase.ts:236-259`). Passe les liens d'auth en **PKCE** (`flowType: 'pkce'`, `exchangeCodeForSession(code)`), n'accepte plus jamais de jetons `access_token/refresh_token` dans un lien, et demande confirmation si un autre compte est déjà connecté. Tests : lien avec jetons refusé, code PKCE accepté, confirmation de changement de compte. Vérifie le flux réel des e-mails (confirmation, magic link, réinitialisation) avec les modèles de `supabase/templates/` (`{{ .ConfirmationURL }}` / `token_hash`) — coordonne avec ops si un modèle doit changer.
- [ ] **A2 MINEUR** : un invité du stand ne doit pas pouvoir afficher de faux temps aux autres invités : n'affiche que les états/temps émis par le pilote (vérification de l'émetteur selon le protocole/STAND.md ; si impossible côté client, documente la limite).

## Compte-rendu K6 (client)
STATUS: DONE
TASK: K6 (A1 important, A2 mineur)
CHANGED: app/src/services/auth/{client,supabase,errors}.ts, services/contracts.ts, features/auth/useAccountBoot.ts, i18n auth (link.*, errors.linkInvalid), services/stand/{channel,guest}.ts, features/stand/WatchScreen.tsx, i18n cloud, tests
TESTS: ok — tsc, lint 0, jest 688, `npm run ci` racine vert (pgTAP 579, gen:check)
NOTE A1 : `flowType: 'pkce'` ; `handleDeepLink` n'échange plus QUE `code` (exchangeCodeForSession) — `access_token` / `refresh_token` / `token_hash` dans un lien sont ignorés (plus de setSession ni verifyOtp). Si un compte est déjà ouvert et que ce téléphone n'a pas demandé de lien (indicateur posé par inscription, lien magique, renvoi, réinitialisation), le lien n'est PAS appliqué : retour `confirm`, alerte « Se connecter avec ce lien ? » nommant le compte ouvert, appliqué seulement sur « Continuer » (`confirmPendingLink`), abandonné sur « Annuler ». Un code étranger échoue faute de vérificateur → erreur `linkInvalid` (« lien expiré, déjà utilisé ou pas demandé sur ce téléphone »). Tests : liens avec jetons refusés, code PKCE accepté, code sans vérificateur refusé, confirmation / annulation, pas de confirmation pour une demande faite sur ce téléphone.
Limites A1 : le code PKCE ne contient pas l'e-mail cible, l'alerte montre donc le compte ACTUEL (pas le compte cible) ; l'indicateur « demande en attente » est en mémoire (après redémarrage l'app redemande confirmation si un compte est ouvert : sûr par défaut). Un lien ouvert sur un autre téléphone que celui de la demande échoue (c'est voulu). Les liens vérifiés (App Links / Universal Links) restent à faire pour empêcher une autre appli de revendiquer `chronokart://`.
Modèles d'e-mail (`supabase/templates/`) : vérifiés, tous utilisent `{{ .ConfirmationURL }}` (aucun `token_hash` ni jeton) ; avec PKCE, Supabase redirige vers `redirect_to?code=…` : AUCUN changement de modèle nécessaire côté ops. À vérifier sur un vrai projet : `site_url`/`additional_redirect_urls` de config.toml contiennent bien `chronokart://account/callback` et `…/reset` (c'est le cas dans le dépôt).
NOTE A2 : un invité peut toujours émettre `state`/`lap` (Broadcast ne porte pas l'émetteur : impossible à empêcher côté client). L'app garde le filtrage `SENDERS` et signale « Non vérifié » (badge rouge) à l'invité dès que la présence montre plus d'un appareil annonçant `role: driver`. Limite documentée : un invité qui n'annonce pas de rôle `driver` mais émet quand même de faux `state` n'est pas détecté.
