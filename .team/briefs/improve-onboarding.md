# Brief — agent `onboarding` (parcours de premier lancement)

Worktree `C:\Users\Quentin\Downloads\kartbox\kartbox\tinykart-onboarding`, branche `improve-onboarding`.
Lis d'abord `improve-common.md` puis `_common.md`.

## Périmètre
`app/src/features/onboarding/**`, `app/src/app/onboarding.tsx`, `app/src/app/onboarding/**` si
tu veux des routes par étape, i18n `onboarding`. Tu peux aussi :
- ajouter le rendu conditionnel d'un composant de visite guidée dans
  `app/src/features/live/LiveScreen.tsx`, une ligne d'import et une ligne JSX
  (`{tour ? <LiveTour/> : null}`), et rien d'autre dans ce fichier qui appartient à `motion` ;
- dans `app/src/app/(tabs)/_layout.tsx`, ne modifier que la logique de redirection vers l'onboarding.

## État actuel
`features/onboarding/OnboardingScreen.tsx` : 3 slides, choix de la source, permissions,
« écran éteint ». L'état est dans un `useState` (non reprenable). Le parcours n'est pas relançable
et ne propose ni compte, ni profil, ni matériel, ni circuit, ni tour d'essai.

## À livrer
1. **Machine d'états pure** `features/onboarding/machine.ts` sur le contrat `OnboardingState`
   (`contracts.ts`) : `initial(mode)`, `next`, `back`, `skip`, `goTo`, `resume`, `progress`
   (index et total visibles). Elle est **persistée après chaque transition** dans
   `repos.settings` (clé `onboarding.state`) : si l'app est tuée, on reprend à la bonne étape.
   Tests Jest exhaustifs.
2. **Les 8 étapes**, chacune passable (« Passer »), avec un indicateur de progression toujours
   visible et un retour :
   1. **Bienvenue** : 3 écrans maximum (chrono précis, analyse, progression) avec des illustrations
      originales animées (SVG + Reanimated, léger parallaxe au glissement). « Commencer » est
      toujours visible.
   2. **Compte** : `<AuthPanel context="onboarding" onDone={…} />` de `@/features/auth/AuthPanel`.
      Ne réimplémente rien, l'agent auth le remplit. L'étape est sautée automatiquement si
      `getAuthService().configured === false`.
   3. **Profil pilote** : prénom, niveau (débutant → compétition), type de kart (location, 2T, 4T,
      électrique) et catégorie libre, unités km/h ou mph. Écrit dans `settings.profile` et
      `settings.units` (types `PilotProfile`), avec `updatedAt = Date.now()`. Tout reste modifiable
      plus tard.
   4. **Permissions** : un écran d'explication **avant** chaque demande système, avec le pourquoi en
      une phrase.
      - Localisation pendant la session (toujours).
      - Bluetooth (si KartBox, via `services.kartbox.ensureReady()`).
      - Notifications (Android 13+ seulement, pour la notification « chrono en cours » du service
        de premier plan : `PermissionsAndroid.request(POST_NOTIFICATIONS)` ; ailleurs, sautée).
      - « Continuer écran éteint » (localisation en arrière-plan) reste une option.
      - Si refus : explication, bouton « Ouvrir les réglages » (`Linking.openSettings()`), l'app
        reste utilisable. Réutilise `features/permissions/permissions.ts` sans le modifier.
   5. **Matériel** : « J'ai un boîtier KartBox » mène à l'**appairage guidé animé** : allumer,
      approcher, détecté, connecté, batterie, avec une animation d'ondes radio. Utilise
      `services.kartbox` (scan / connect / status). Fais un composant réutilisable
      `features/onboarding/KartBoxPairingGuide.tsx`, que l'écran KartBox pourra aussi utiliser.
      « J'utilise mon téléphone » mène aux conseils de fixation du support (illustrés). Le choix
      écrit `preferredSource`.
   6. **Circuit** : si la localisation est accordée, `detectTrack` sur la position courante
      (`@chrono/timing-core`, circuits de `repos.tracks`). Sinon, recherche dans la bibliothèque
      locale ou création rapide (`/track/edit`, ou « je roulerai un tour pour le créer »).
   7. **Tour d'essai guidé** :
      - Lance le simulateur (`setPendingReplay` + démo, voir `features/simulator/`) vers `/live`
        avec un paramètre `tour=1`.
      - `features/onboarding/LiveTour.tsx` superpose des repères expliqués (écart, meilleur tour,
        prédit, secteurs, appui long pour arrêter), une bulle à la fois, avec Suivant et Passer.
      - Le chrono ne doit jamais être masqué : les bulles vont en bord d'écran.
      - Puis un aperçu de l'analyse : le résumé de fin de session de cette démo.
   8. **Fin** : récapitulatif (compte, profil, matériel, circuit) et un gros bouton « Lancer ma
      première vraie session », qui ouvre `/live`. Un lien secondaire ramène à l'accueil.
3. **Utilisateurs existants** : si `settings.onboardingDone === true` et qu'aucun état
   d'onboarding n'existe, on est en mode `whatsNew`. Un court écran « Quoi de neuf » (2 ou 3 points :
   comptes et sauvegarde, onboarding, animations) propose de créer un compte et d'y importer ses
   sessions (`AuthPanel` puis l'écran d'import de l'agent auth, s'il est configuré). Il est montré
   une fois, puis `whatsNewSeen = '2.0'`. Les nouveaux utilisateurs ne le voient pas.
4. **Relançable** : la route `/onboarding?replay=1` repart de Bienvenue en mode `full` sans
   effacer les données. L'agent ux ajoute la ligne « Revoir la présentation » dans les Réglages :
   donne-lui l'URL exacte dans ton rapport.
5. Accessibilité : lecteur d'écran sur tout le parcours (titres en header, progression annoncée
   « Étape 3 sur 8 »), 44 pt, `useMotion().reduced` qui remplace parallaxe et ondes par des fondus.
6. Tests Jest : machine, reprise après un redémarrage simulé, passer chaque étape, mode
   `whatsNew`, refus de permission (mock), étape compte sautée quand non configuré.

## Critères de fin
Parcours complet utilisable avec et sans compte, reprenable, passable, relançable, Quoi de neuf.
Les anciens testID `onboarding-*` utilisés par `app/.maestro` ne sont pas cassés sans mise à jour
des flows (signale-le à qa dans ton rapport : liste des testID). Qualité verte.
