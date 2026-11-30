# Captures d'écran des stores

Toutes les captures sont faites **en mode simulateur** (session rejouée, aucune donnée réelle), thème sombre, en français puis en anglais, par le flow Maestro `app/.maestro/screenshots.yaml`, lancé par `npm run screenshots` **depuis la racine du dépôt**. Seule la capture 08 (appairage KartBox) est manuelle : elle demande un vrai boîtier.

## Plan des captures (ordre d'affichage)

| #   | Écran                        | Orientation | Ce qu'on doit voir                                                                       | Légende FR / EN                                                      |
| --- | ---------------------------- | ----------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 1   | Live                         | paysage     | chrono qui tourne, delta vert, dernier/meilleur tour, secteur en cours, signal KartBox    | « Ton delta en direct » / "Your live delta"                          |
| 2   | Live, flash meilleur tour    | paysage     | flash plein écran du meilleur tour                                                        | « Chaque tour, d'un coup d'œil » / "Every lap at a glance"            |
| 3   | Résumé de fin de session     | portrait    | meilleur tour, théorique, régularité, secteur où l'on perd le plus                        | « Ce qu'il faut retenir » / "What matters, after each run"           |
| 4   | Détail session               | portrait    | liste des tours, graphe vitesse/distance, carte colorée par la vitesse                    | « Analyse chaque session » / "Analyze every session"                 |
| 5   | Comparaison de deux tours    | portrait    | courbes superposées et delta cumulé                                                       | « Trouve où tu perds du temps » / "Find where you lose time"         |
| 6   | Circuits                     | portrait    | bibliothèque + détail avec progression du meilleur tour                                   | « Tes circuits, ta progression » / "Your tracks, your progress"      |
| 7   | Partage                      | portrait    | image de partage de la session                                                            | « Partage tes chronos » / "Share your times"                         |
| 8   | Appairage KartBox (option)   | portrait    | boîtier trouvé, batterie, 25 Hz                                                            | « GPS 25 Hz en Bluetooth » / "25 Hz GPS over Bluetooth"              |

Les légendes sont à ajouter au montage (ou laissées de côté : les captures brutes sont acceptées).

## Formats requis

| Store     | Appareil                   | Taille (px)                          | Nombre     |
| --------- | -------------------------- | ------------------------------------ | ---------- |
| Play      | Téléphone                  | côté 320 à 3840, ratio ≤ 2:1 (ex. 1080×2400, ou 2400×1080 en paysage) | 2 à 8      |
| Play      | Tablette 7" et 10" (conseillé) | ex. 1600×2560                     | jusqu'à 8  |
| Play      | Image de présentation      | 1024×500                             | 1          |
| App Store | iPhone 6,9"                | 1320×2868 (ou 2868×1320 paysage)     | 1 à 10     |
| App Store | iPad 13" (`supportsTablet`) | 2064×2752                           | 1 à 10     |

## Génération

Arborescence produite : `store/screenshots/<LANG>/<PLATFORM>/<nn>-<écran>.png` (par ex. `fr-FR/android/01-live.png`).

### Android (émulateur ou téléphone)

```bash
# 1. Build preview installé sur l'émulateur (Pixel 8 Pro, API 35, 1344×2992 ou équivalent)
cd app
npx eas-cli@latest build --profile preview --platform android   # puis installer l'APK

# 2. Langue et thème
adb shell "cmd locale set-app-locales io.github.kidofdev.chronokart --locales fr-FR"
adb shell "cmd uimode night yes"

# 3. Mode démo de la barre d'état (heure 12:00, batterie pleine, sans notifications)
adb shell settings put global sysui_demo_allowed 1
adb shell am broadcast -a com.android.systemui.demo -e command enter
adb shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 1200
adb shell am broadcast -a com.android.systemui.demo -e command battery -e level 100 -e plugged false
adb shell am broadcast -a com.android.systemui.demo -e command notifications -e visible false

# 4. Captures (depuis la racine du dépôt : cd ..)
cd ..
npm run screenshots -- -e LANG=fr-FR -e PLATFORM=android
npm run screenshots -- -e LANG=en-US -e PLATFORM=android
```

### iOS (simulateur, sur Mac)

```bash
npx eas-cli@latest build --profile preview-simulator --platform ios   # app autonome pour simulateur, sans Metro
xcrun simctl boot "iPhone 17 Pro Max"
xcrun simctl status_bar booted override --time 12:00 --batteryLevel 100 --batteryState charged --cellularBars 4
xcrun simctl ui booted appearance dark
npm run screenshots -- -e LANG=fr-FR -e PLATFORM=ios   # depuis la racine du dépôt
npm run screenshots -- -e LANG=en-US -e PLATFORM=ios
```

Le flow règle lui-même la langue et le thème sombre **dans l'appli** (indépendamment de la langue de l'appareil) et refuse de tourner si `LANG` (`fr-FR`/`en-US`) ou `PLATFORM` (`android`/`ios`) manque. Fichiers produits dans `store/screenshots/<LANG>/<PLATFORM>/` : `01-live`, `02-live-lap-flash`, `03-summary`, `04-session-detail`, `04-session-analysis`, `05-compare`, `06-tracks`, `06-track-detail`, `07-share`. Si ta version de Maestro écrit les captures ailleurs, ajoute `--test-output-dir .`. La capture 02 (flash) peut tomber en fin de fondu : relance si besoin. Détails : `app/.maestro/README.md`.

### Capture 08 (manuelle)

Téléphone réel + boîtier KartBox allumé dehors : Réglages → Boîtier KartBox → appairer, attendre l'état connecté (batterie, 25 Hz), capture système, puis enregistrer sous `store/screenshots/<LANG>/<PLATFORM>/08-kartbox.png` (même mode démo de la barre d'état).

## Vérifier avant d'envoyer

- Aucune donnée personnelle (nom de pilote fictif, circuit de démonstration du simulateur).
- Aucun logo ni élément de marque tierce, pas de capture de la barre de notifications.
- Chiffres cohérents d'une capture à l'autre (même session simulée).
