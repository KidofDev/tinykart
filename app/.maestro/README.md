# Tests E2E Maestro — Chrono Karting

`appId: io.github.kidofdev.chronokart`. Les flows utilisent les `testID` de `app/src/features/TEST_IDS.md`, et des regex FR|EN seulement quand un élément n'a pas d'id (options de `Segmented`, action « Comparer », boutons système). Aucun délai fixe : `extendedWaitUntil` partout.

| Flow | Ce qu'il vérifie | Durée (émulateur) |
|---|---|---|
| `onboarding.yaml` | présentation, choix de source, écran d'explication avant la demande système, **refus**, puis **acceptation** depuis l'accueil (explication + demande) → Live → appui long sans données → retour accueil | ~1 min |
| `track-create.yaml` | Circuits → Créer : nom, ligne d'arrivée (2 appuis), 2 secteurs (2 appuis chacun), enregistrement, détail, retour à la liste | ~40 s |
| `simulated-session.yaml` | lien profond simulateur ×4, ≥ 3 tours, delta signé, théorique, fin par appui long, résumé (meilleur tour, régularité, nb de tours, record) | ~2 min |
| `analysis.yaml` | détail de session, choix d'un tour, graphe vitesse, carte, comparaison de deux tours (delta, courbes, carte) | ~2 min 30 |
| `export.yaml` | export CSV puis GPX jusqu'à la feuille de partage système (nom du fichier visible), aucune alerte d'erreur | ~2 min 30 |
| `screenshots.yaml` (tag `screenshots`) | captures des stores du plan `store/screenshots/README.md` | ~3 min |

`subflows/` : briques appelées par `runFlow` (fin d'onboarding rapide, session simulée complète, ouverture du détail, fermeture de la feuille de partage). `config.yaml` ne lance que les flows racine et exclut le tag `screenshots`.

Chaque flow repart d'une appli vide (`clearState: true`) et fabrique ses propres données : on peut lancer n'importe quel flow seul.

## Lancer en local

Prérequis : Maestro CLI (`curl -fsSL "https://get.maestro.mobile.dev" | bash`), un émulateur Android (API 35 conseillée) ou un simulateur iOS, et un build **autonome** de l'appli (pas Expo Go : le lien profond `chronokart://` et les modules natifs sont nécessaires).

```bash
# Android : APK preview (EAS) ou build release local
cd app && npx eas-cli@latest build --profile preview --platform android   # puis adb install
# ou, sur Linux/macOS : npx expo prebuild --platform android && (cd android && ./gradlew assembleRelease)

# depuis la racine du dépôt
maestro test app/.maestro                         # tous les flows E2E (sans les captures)
maestro test app/.maestro/simulated-session.yaml  # un seul flow
maestro test app/.maestro --include-tags live     # par tag (e2e, onboarding, tracks, live, analysis, export)
```

iOS (Mac) : `npx eas-cli@latest build --profile preview-simulator --platform ios`, installer l'app sur le simulateur, puis les mêmes commandes.

### Vérifications sans appareil (cette machine, CI)

```bash
node app/.maestro/check-testids.mjs   # chaque `id:` des flows existe dans app/src (+ syntaxe YAML, fichiers runFlow)
node scripts/check-i18n.mjs           # clés FR = EN, variables {{x}}, clés utilisées présentes, chaînes JSX en dur
```

Les deux sortent en code 1 en cas d'erreur. À lancer après tout renommage de `testID` (prévenir `qa`, cf. TEST_IDS.md).

## En CI

`.github/workflows/e2e-android.yml` (nocturne + manuel) : `npm ci` → `expo prebuild` → `assembleRelease` x86_64 → émulateur API 35 (`reactivecircus/android-emulator-runner`) → `maestro test app/.maestro --exclude-tags screenshots --format junit`. Rapport JUnit et sorties de débogage en artefact `maestro-results`.

Recommandé (rôle release/lead) : ajouter `node app/.maestro/check-testids.mjs && node scripts/check-i18n.mjs` au job `ci.yml` (rapide, sans émulateur) — voir docs/QA.md.

## Captures des stores

```bash
# Android, depuis la racine du dépôt (les fichiers sont écrits relativement au dossier courant)
adb shell "cmd uimode night yes"
adb shell settings put global sysui_demo_allowed 1
adb shell am broadcast -a com.android.systemui.demo -e command enter
adb shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 1200
adb shell am broadcast -a com.android.systemui.demo -e command notifications -e visible false
maestro test app/.maestro/screenshots.yaml -e LANG=fr-FR -e PLATFORM=android
maestro test app/.maestro/screenshots.yaml -e LANG=en-US -e PLATFORM=android

# iOS (Mac)
xcrun simctl status_bar booted override --time 12:00 --batteryLevel 100 --batteryState charged
maestro test app/.maestro/screenshots.yaml -e LANG=fr-FR -e PLATFORM=ios
maestro test app/.maestro/screenshots.yaml -e LANG=en-US -e PLATFORM=ios
```

Résultat : `store/screenshots/<LANG>/<PLATFORM>/` avec `01-live`, `02-live-lap-flash` (paysage), `03-summary`, `04-session-detail`, `04-session-analysis`, `05-compare`, `06-tracks`, `06-track-detail`, `07-share`. La langue et le thème sombre sont réglés **dans l'appli** par le flow (indépendant de la locale de l'appareil). Le flow refuse de tourner si `LANG` ou `PLATFORM` manque ou est invalide.

Si votre version de Maestro range les captures dans son dossier d'artefacts au lieu du dossier courant, ajoutez `--test-output-dir .` (les chemins des captures restent relatifs).

Limites : la capture 08 (appairage KartBox) demande un vrai boîtier, à faire à la main ; la capture 02 (flash) peut tomber en fin de fondu (780 ms), la refaire si besoin. Le delta (vert/rouge) dépend de la session simulée (déterministe : même rendu à chaque exécution).
