# Chrono Karting

Chronomètre GPS de karting pour Android et iPhone, avec ou sans le boîtier **KartBox**.

- Tours, meilleur tour, **delta prédictif en direct**, secteurs et tour théorique.
- GPS du téléphone (1 à 10 Hz) ou boîtier KartBox en Bluetooth (GPS u-blox 25 Hz, multi-constellations). Les temps du boîtier sont calculés sur l'horloge GPS : la latence Bluetooth ne change rien aux tours.
- Analyse après la session : vitesse sur la distance, carte du tracé, comparaison de deux tours, régularité, notes de réglages.
- Hors ligne, sans compte, sans publicité, sans traceur. Tout reste sur le téléphone ([confidentialité](docs/privacy.md)).
- Interface en français et en anglais, thème sombre et clair.

> Captures d'écran : à venir (générées par `npm run screenshots` depuis le mode simulateur, voir [store/screenshots](store/screenshots/README.md)).

## Le boîtier KartBox

```
[GPS NEO-M9N] --série UBX--> [XIAO nRF52840 Sense] --Bluetooth LE--> [Téléphone : Chrono Karting]
                              (charge USB-C, batterie, capteur de mouvement)
```

Pièces, câblage et programmation : [`firmware/KartBox_XIAO/`](firmware/KartBox_XIAO/). Protocole Bluetooth : [`packages/kartbox-protocol/`](packages/kartbox-protocol/).

## Structure du dépôt

| Dossier                      | Contenu                                                                 |
| ---------------------------- | ----------------------------------------------------------------------- |
| `app/`                       | Appli Expo (SDK 58, React Native 0.88, TypeScript strict, expo-router)  |
| `packages/timing-core/`      | Moteur de chrono et d'analyse en TypeScript pur (sans React), testé     |
| `packages/kartbox-protocol/` | Codec des trames Bluetooth du boîtier et spécification                  |
| `firmware/KartBox_XIAO/`     | Firmware Arduino du boîtier (cœur Seeed nRF52, Bluefruit)               |
| `firmware/legacy-esp32/`     | Ancienne version ESP32-C3, référence seulement                          |
| `docs/`                      | Publication, confidentialité, mentions légales, architecture            |
| `store/`                     | Fiches Play Store / App Store et plan des captures                      |
| `legacy/pwa/`                | Ancienne appli web, gardée comme référence de la logique de chrono      |
| `.github/workflows/`         | CI (format, types, lint, tests), firmware, E2E Android, build EAS       |

Architecture : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Démarrer en développement

Prérequis : Node LTS (≥ 20), npm, un téléphone Android ou iPhone. L'appli utilise des modules natifs (Bluetooth, carte, SQLite) : **Expo Go ne suffit pas**, il faut un _development build_.

```bash
npm ci                         # installe tout le monorepo (workspaces npm)

# 1. Construire le dev client une fois (cloud EAS, compte Expo requis)
cd app
npx eas-cli@latest build --profile development --platform android   # APK à installer
npx eas-cli@latest build --profile development-simulator --platform ios   # simulateur iOS (Mac)

# 2. Lancer le serveur de développement
npx expo start --dev-client
```

Sur un Mac ou un Linux avec le SDK Android, `npx expo run:android` / `npx expo run:ios` construisent le dev client en local.

### Sans circuit ni boîtier : le mode simulateur

L'appli rejoue une session enregistrée (×1, ×2, ×4) depuis l'accueil, ou par lien profond :

```bash
adb shell am start -a android.intent.action.VIEW -d "chronokart://simulator?autostart=1&speed=4"   # Android
xcrun simctl openurl booted "chronokart://simulator?autostart=1&speed=4"                       # simulateur iOS
```

### Tests et qualité

```bash
npm run format:check   # Prettier
npm run typecheck      # TypeScript (appli + paquets)
npm run lint           # ESLint, zéro avertissement
npm test               # Jest (appli + paquets)
npm run test:static    # testIDs Maestro présents dans le code, clés i18n FR/EN complètes
npm run ci             # tout d'un coup, comme la CI
```

Tests de bout en bout : flows [Maestro](https://maestro.mobile.dev) dans `app/.maestro/` (lancés chaque nuit sur émulateur Android par la CI). En local, appli installée sur un émulateur ou un téléphone :

```bash
npm run test:e2e                                          # tous les flows (hors captures)
npm run screenshots -- -e LANG=fr-FR -e PLATFORM=android  # captures des stores → store/screenshots/fr-FR/android/
```

Les captures se lancent depuis la racine du dépôt, `LANG` (`fr-FR`/`en-US`) et `PLATFORM` (`android`/`ios`) sont obligatoires ; la capture 08 (appairage KartBox) se fait à la main. Détails : [store/screenshots/README.md](store/screenshots/README.md).

### Firmware

```bash
arduino-cli config init --additional-urls https://files.seeedstudio.com/arduino/package_seeeduino_boards_index.json
arduino-cli core update-index && arduino-cli core install Seeeduino:nrf52
arduino-cli compile --fqbn Seeeduino:nrf52:xiaonRF52840Sense firmware/KartBox_XIAO
```

Ou Arduino IDE : carte **Seeed XIAO nRF52840 Sense** du paquet « Seeed nRF52 Boards » (pas la version mbed).

## Publier

Toutes les commandes, dans l'ordre : [docs/PUBLISHING.md](docs/PUBLISHING.md).

## Licence

À définir par l'auteur : le dépôt n'a pas encore de fichier `LICENSE`, donc tous droits réservés par défaut. Les polices (Inter, JetBrains Mono, Barlow Condensed) sont sous licence SIL OFL ; les données cartographiques © contributeurs OpenStreetMap (ODbL).
