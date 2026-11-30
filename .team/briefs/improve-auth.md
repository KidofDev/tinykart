# Brief — agent `auth` (comptes, synchro, suppression de compte)

Worktree `C:\Users\Quentin\Downloads\kartbox\kartbox\tinykart-auth`, branche `improve-auth`.
Lis d'abord `improve-common.md` puis `_common.md`.

## Périmètre
`app/src/features/auth/**`, `app/src/services/auth/**`, `app/src/services/sync/**`, `app/src/app/account/**`
(nouvelles routes), `app/src/data/**` (migration SQLite v2 et appels `markDirty`), `supabase/**`,
`docs/AUTH_SETUP.md`, `docs/delete-account/**`, i18n `auth` et `sync`.
Pour monter le service au démarrage (`start()` de la synchro, gestion des liens profonds), tu peux
modifier `app/src/app/_layout.tsx` en **ajoutant** un hook (une ou deux lignes) : rien d'autre dans ce fichier.

## Déjà fait par le lead
- Contrats dans `contracts.ts` : `AuthService`, `AuthError(code)`, `SyncService`, `PilotProfile`,
  `ImportProgress`. Respecte la sémantique écrite en commentaire.
- `services/auth/index.ts` et `services/sync/index.ts` : implémentations hors ligne,
  `getAuthService()` / `useAuthState()`, `getSyncService()` / `useSyncStatus()`. Remplace
  `createDefaultAuthService` (et l'équivalent sync) pour choisir Supabase quand
  `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` sont définies, et l'implémentation
  hors ligne sinon.
- `supabase/migrations/20261130000000_init.sql` : tables `profiles`, `tracks`, `sessions`, `laps`,
  `setups`, `karts`, RLS sur toutes, `sync_upsert(entity, row_id, payload, row_updated_at, row_deleted_at)`
  (LWW côté serveur), `delete_my_account()`. Relis-le. Corrige-le si besoin **dans une nouvelle
  migration** (il n'est pas encore déployé, tu peux aussi l'éditer directement : note-le).
- `features/auth/AuthPanel.tsx` (props contractuelles) et `AccountSection.tsx` : des placeholders à remplacer.
- `app.config.ts`, `.env.example` : variables `EXPO_PUBLIC_*` (publiques seulement).
- Paquets installés : `@supabase/supabase-js` 2.120, `@react-native-google-signin/google-signin` 17,
  `expo-apple-authentication`, `expo-secure-store`, `expo-intent-launcher`, `fflate`.

## À livrer
1. **AuthService Supabase** (`services/auth/supabase.ts`) :
   - `createClient(url, key, { auth: { storage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false } })`.
   - Rafraîchissement lié à `AppState` (`startAutoRefresh` / `stopAutoRefresh`).
   - Stockage de session dans **expo-secure-store**, qui limite chaque valeur à environ 2 Ko : écris
     un adaptateur qui découpe la valeur en morceaux, documente-le et teste-le.
   - E-mail + mot de passe avec vérification d'adresse, renvoi d'e-mail, mot de passe oublié avec
     lien de récupération dans l'app (`chronokart://account/reset`), lien magique optionnel,
     `handleDeepLink`.
   - Google natif : `GoogleSignin.configure({ webClientId, iosClientId })`, puis `signIn()`, puis
     `response.data.idToken`, puis `supabase.auth.signInWithIdToken({ provider: 'google', token })`.
     Pas de navigateur. Vérifie l'API exacte de la v17 dans les types de
     `node_modules/@react-native-google-signin/google-signin/lib/typescript`.
   - Apple sur iOS : `expo-apple-authentication` avec un nonce (`expo-crypto` : nonce brut envoyé à
     Supabase, SHA-256 passé à Apple), puis `signInWithIdToken({ provider: 'apple', token, nonce })`.
     Le bouton est masqué ailleurs et si `isAvailableAsync()` est faux.
   - Toutes les erreurs Supabase et natives sont converties en `AuthError(code)`. Le code
     `cancelled` est silencieux.
   - `deleteAccount()` appelle `rpc('delete_my_account')`, puis déconnexion, puis effacement de
     l'état de synchro local. Les données locales restent sur le téléphone : propose-le dans l'UI.
2. **SyncService Supabase** (`services/sync/supabase.ts`) :
   - File d'attente hors ligne persistée en SQLite (migration v2 dans `data/schema.ts` : ajoute
     `updated_at` aux sessions et aux karts, plus une table `sync_outbox`).
   - Les repos appellent `markDirty` après chaque écriture (création, fin, renommage, réglages et
     suppression de session ; circuit ; kart).
   - Push via `rpc('sync_upsert')`, pull par curseur `server_updated_at`, tombstones appliqués
     localement, LWW sur `updated_at`.
   - Envoi en arrière-plan (au retour au premier plan, après une session, toutes les N minutes en
     premier plan), jamais pendant une session Live en cours.
   - Fixes compressées en gzip + base64 avec fflate.
   - Conflits documentés dans `services/sync/README.md`.
   - `importLocal(onProgress)` reprenable. `exportMyData()` produit un fichier JSON partageable.
3. **UI** (`features/auth/`) :
   - `AuthPanel` : boutons « Continuer avec Google », « avec Apple » (iOS), « avec e-mail »,
     « Continuer sans compte » (onboarding seulement).
   - Formulaire e-mail : validation en temps réel, afficher/masquer le mot de passe, bascule
     inscription / connexion, « Mot de passe oublié ? ».
   - Écran « Vérifie ta boîte mail » avec bouton « Renvoyer » (compte à rebours) et « Ouvrir l'app mail »
     (Android : `expo-intent-launcher` avec l'action MAIN et la catégorie APP_EMAIL ; iOS : `message:`).
   - Routes `app/account/*` : compte, nouveau mot de passe, import.
   - `AccountSection` pour les Réglages : non connecté, bouton « Créer un compte / Se connecter » ;
     connecté, e-mail, état de synchro (`useSyncStatus`), « Synchroniser maintenant », « Exporter mes
     données », « Se déconnecter », « Supprimer mon compte ». La suppression demande de taper
     SUPPRIMER/DELETE : c'est irréversible, donc la confirmation est justifiée ici.
   - Écran d'**import des sessions locales** après la création du compte, avec une animation de
     progression (`ImportProgress`). Utilise `AnimatedNumber` et `Skeleton` de `@/design`.
4. **Backend en code** :
   - `supabase/config.toml` : site_url `chronokart://`, redirections `chronokart://**`,
     confirmations d'e-mail actives, providers google et apple activés avec client IDs via `env()`,
     `skip_nonce_check` pour Google.
   - Templates d'e-mails `supabase/templates/*.html` (confirmation, magic link, récupération,
     changement d'e-mail) aux couleurs de l'app (fond `#0B0D10`, accent `#3CC8F4`). Ils sont
     bilingues FR puis EN dans le même e-mail, car Supabase n'a qu'un template par type.
5. **Docs** :
   - `docs/AUTH_SETUP.md` : la liste exacte des étapes pour le propriétaire.
     - Projet Supabase : région UE, `supabase link`, `supabase db push`, secrets.
     - Google Cloud : écran de consentement ; client IDs Web, iOS et Android, ce dernier avec les
       SHA-1 du keystore EAS et de la clé d'upload Play (`eas credentials`).
     - Apple : App ID avec la capacité Sign in with Apple, Services ID, clé .p8, configuration du
       provider Apple dans Supabase.
     - URLs de redirection et variables `.env`.
     - Secrets EAS : `eas env:create` pour chaque `EXPO_PUBLIC_*`.
     - Vérification finale.
   - `docs/delete-account/index.html` : page web statique FR/EN pour la fiche Google Play. Elle
     explique la suppression dans l'app et offre une demande par e-mail via un lien `mailto:` à une
     adresse placeholder `privacy@…` que le propriétaire remplacera ; dis-le dans AUTH_SETUP.
6. **Tests Jest** :
   - Adaptateur SecureStore découpé.
   - Correspondance des erreurs vers `AuthError`.
   - AuthService avec un client Supabase mocké : inscription avec vérification, connexion, Google
     annulé, suppression.
   - SyncService : file hors ligne qui survit à un redémarrage, LWW dans les deux sens, tombstone,
     reprise d'import, aucune synchro pendant une session Live.

## Critères de fin
Tout ce qui précède est commité. L'app sans `.env` se comporte exactement comme avant : aucune UI
de compte, aucun appel réseau. Qualité verte. Les 378 tests existants passent.
