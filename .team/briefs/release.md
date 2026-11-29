# Brief — agent `release` (publication)

Worktree : `C:\Users\Quentin\Downloads\kartbox\kartbox\tinykart-release` · branche `rebuild-release`.
Lis d'abord `.team/briefs/_common.md`.

## Rôle
Tout préparer pour que l'utilisateur n'ait plus qu'à lancer la publication. **Aucune soumission réelle** (`eas submit` interdit), aucun build distant lancé (pas de compte EAS connecté), aucun secret dans le dépôt.

## Périmètre
- Possède : `app/app.json` (→ tu peux le convertir en `app/app.config.ts` si utile), `app/eas.json`, `.github/**`, `docs/**` (sauf `docs/QA.md`), `README.md` racine, `store/**` (fiches et captures).
- Ne touche pas : code de l'appli, paquets, firmware.

## Contexte important
- Android : l'appli remplace la TWA déjà publiée → **même package** `io.github.kidofdev.chronokart`, `versionCode` ≥ 2 (déjà mis), signée avec la clé d'upload existante (keystore local de l'utilisateur, **jamais versionné**) ou via les identifiants gérés par EAS. Documente les deux options (import du keystore existant dans EAS : `eas credentials`).
- iOS : nouvelle appli, bundle id `io.github.kidofdev.chronokart` (vérifie qu'il convient ; sinon propose une alternative dans DECISIONS).
- `eas build --local` ne fonctionne pas sous Windows → builds cloud lancés par l'utilisateur ou CI.

## À faire
1. **app.json / app.config.ts** : nom, slug, scheme `chronokart`, versions (`version` 2.0.0, `ios.buildNumber`, `android.versionCode`, avec `runtimeVersion`/`appVersionSource` cohérents avec EAS — préfère `"appVersionSource": "remote"` + `autoIncrement` en production), orientation (`default` : portrait + paysage pour Live), **permissions minimales justifiées** : Android `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `ACCESS_BACKGROUND_LOCATION` (seulement session active), `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `BLUETOOTH_SCAN` (neverForLocation), `BLUETOOTH_CONNECT`, `VIBRATE`, `WAKE_LOCK` ; `blockedPermissions` pour tout le reste ajouté par des libs (ex. `RECORD_AUDIO`, `READ_PHONE_STATE`, anciennes permissions stockage) ; iOS `NSLocationWhenInUseUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`, `NSBluetoothAlwaysUsageDescription`, `UIBackgroundModes: [location, bluetooth-central]`, textes FR/EN (localisation des InfoPlist via `locales` d'Expo). Plugins : expo-location (options background + foreground service), react-native-ble-plx (`isBackgroundEnabled`, `modes: ["central"]`, `neverForLocation: true`, textes), maplibre, expo-build-properties (minSdk ≥ 24, cible SDK conforme Play 2026 — vérifie la doc), expo-splash-screen (fond `#0B0D10`), expo-localization. Vérifie chaque option dans la doc officielle actuelle de chaque plugin.
   - Vérifie `npx expo config --type public` sans erreur et `npx expo-doctor` (note les avertissements restants et pourquoi).
2. **eas.json** : profils `development` (dev client, distribution interne, APK), `preview` (APK interne, canal preview), `production` (AAB Android, autoIncrement, canal production), `submit.production` **squelette sans identifiants** (champs à remplir commentés dans la doc). `cli.version` récent, `appVersionSource: remote`.
3. **CI GitHub Actions** (`.github/workflows/`) :
   - `ci.yml` sur PR et push `rebuild`/`main` : `npm ci`, `npm run format:check`, `npm run typecheck`, `npm run lint`, `npm test` (Node LTS, cache npm).
   - `firmware.yml` : compile `firmware/KartBox_XIAO` avec `arduino-cli` (core Seeed nRF52, URL d'index officielle Seeed) + tests g++ de `ubx.h` si présents.
   - `e2e-android.yml` (manuel + nightly) : build `npx expo prebuild` + `./gradlew assembleRelease` (ou build EAS local sur ubuntu), émulateur (`reactivecircus/android-emulator-runner`), installation de Maestro, `maestro test app/.maestro`.
   - `eas-build.yml` sur tag `v*` : `expo/expo-github-action` avec secret `EXPO_TOKEN`, `eas build --platform all --profile production --non-interactive --no-wait`. Jamais de submit automatique.
   - Vérifie la syntaxe (yaml valide) ; si `actionlint` n'est pas dispo, relis soigneusement.
4. **Docs** :
   - `README.md` racine propre (présentation, captures à venir, structure du monorepo, démarrage dev : `npm ci`, dev client, simulateur, tests, firmware, licence).
   - `docs/PUBLISHING.md` : **la liste exacte des commandes** à lancer par l'utilisateur, dans l'ordre : création compte/projet EAS (`npx eas-cli@latest login`, `eas init` → `projectId`), import du keystore Android existant, identifiants Apple, builds `preview` pour test, `production`, `eas submit` (Android : piste interne d'abord ; iOS : TestFlight), checklist Play Console (fiche, Data safety, déclaration localisation en arrière-plan avec vidéo, classification du contenu, public cible) et App Store Connect (confidentialité « Data Not Collected », Review notes avec le mode simulateur pour l'évaluateur, export compliance), incrément de version, mise à jour OTA éventuelle (`eas update`) ou pas.
   - `docs/privacy.md` (FR + EN) : aucune donnée collectée, tout reste sur l'appareil, localisation et Bluetooth utilisés uniquement pour le chrono, tuiles de carte téléchargées depuis le fournisseur choisi (IP visible du fournisseur), pas de compte, pas de pub, pas de traceur, contact. `docs/legal.md` (mentions légales : éditeur à compléter par l'utilisateur — laisse des champs `<À COMPLÉTER>`, ne mets aucune donnée personnelle).
   - `docs/ARCHITECTURE.md` court pointant vers `.team/ARCHITECTURE.md` ou résumé public.
5. **Fiches stores** (`store/`) : `store/listing/fr-FR/` et `store/listing/en-US/` : titre (≤ 30), sous-titre/description courte (≤ 80 Play, ≤ 30 sous-titre iOS), description longue, mots-clés iOS (≤ 100), notes de version, texte de la déclaration localisation en arrière-plan, Data safety (réponses), catégorie (Sports). `store/screenshots/README.md` : plan des captures (Live paysage, session, comparaison, circuits, partage) et procédure de génération depuis le mode simulateur avec un flow Maestro dédié (`app/.maestro/screenshots.yaml` sera écrit par `qa` — décris ce qu'il doit faire dans ton rapport « Demandes »).
6. Ajoute à `docs/PUBLISHING.md` une section « Ce qui reste manuel et pourquoi » (comptes, paiement des frais développeur, signature, questionnaires des stores).

## Critères de fin
- `cd app && npx expo config --type public` OK ; `npx expo-doctor` lancé et résultat noté ; JSON/YAML valides ; prettier OK sur les fichiers concernés (Markdown exclu).
- Tous les fichiers ci-dessus présents. Tout commité sur `rebuild-release`.
