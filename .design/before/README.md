# Captures « avant » (mission redesign, tâche D0)

146 fichiers PNG, un par écran / état, **sombre** (`-sombre`) et **clair** (`-clair`), téléphone 390×844 (×2) ; le Live est en paysage 844×390 (×2).
Nommage : `S<nn>-<écran>[-<état>]-<sombre|clair>.png`, `S<nn>` = numéro dans `.design/SCREENS.md`.
Base de code photographiée : branche `redesign` (= `improve`), commit `9c90b45`, aucune modification de l'interface.

## Relancer la preview web

La preview vient de la branche `preview-web-improve` (shims de `react-native-ble-plx`, Skia, MapLibre, expo-sqlite). On **n'en commite rien** sur `team/dev` :

```bash
git checkout preview-web-improve -- app/app.json app/metro.config.js app/web-shims && git reset -q   # fichiers non indexés
```

Puis ajouter à la fin de `app/web-shims/skia.tsx` (les graphes animés de `features/charts` utilisent `Group`, absent du shim d'origine : sans lui le détail de session plante) et remplacer l'import `react-native-svg` par `import Svg, { Circle as SvgCircle, G as SvgG, Line as SvgLine, Path as SvgPath } from 'react-native-svg';` :

```tsx
export function Group({ children }: { opacity?: unknown; children?: ReactNode }) {
  return <SvgG>{children}</SvgG>;
}
```

```bash
cd app && CI=1 npx expo start --web --port 8081
```

Metro en mode `CI=1` ne surveille pas les fichiers : **redémarrer** le serveur après toute modification d'un shim. Le premier chargement compile ~1 min.
Avant de commiter autre chose : `git checkout HEAD -- app/app.json && rm -r app/metro.config.js app/web-shims`.

## Relancer les captures

Pilotage : Edge installé (Chromium) via `playwright-core`, **hors du dépôt** (le MCP chrome-devtools et le panneau navigateur wmux ne permettent ni de fixer la taille ni le thème).

```bash
mkdir ~/cap && cp .design/capture/*.mjs ~/cap && cd ~/cap && npm init -y && npm i playwright-core
export OUT_DIR=<dépôt>/.design/after     # dossier de sortie (défaut : .design/before, relatif au dossier courant)
node stageA.mjs dark;  node stageA.mjs light   # onboarding, visite du Live, 1re session ; crée l'état (localStorage) du contexte
node stageB0.mjs dark; node stageB0.mjs light  # états du Live (paysage) + 2 sessions de plus
node stageB.mjs dark;  node stageB.mjs light   # accueil, sessions, résumé, détail, comparaison, circuits, éditeur, réglages, KartBox, karts, simulateur, permission, à propos
node stageC.mjs dark;  node stageC.mjs light   # première ouverture (états vides), squelettes, image de partage, toast
node sheet.mjs sombre S0 planche               # planche contact pour relire
```

Points techniques à connaître :
- **Un contexte navigateur par orientation** : `setViewportSize` en émulation mobile déforme la mise en page (contenu zoomé, décalé). Les scripts rouvrent donc un contexte (`storageState` sauvegardé entre deux) pour passer de portrait à paysage.
- Les données de l'app sont dans `localStorage` (shim sqlite), d'où l'état partagé via `storageState` ; les sessions viennent du **simulateur** (`/simulator?autostart=1&speed=4`, ~50 s ⇒ 3 tours) arrêté par appui long (1,2 s) sur `live-stop`.
- Le toast rouge de développement d'Expo (`#error-toast`, shadow DOM) est masqué par un `addInitScript` dans `lib.mjs`.
- Chemins Edge et `OUT_DIR` : voir `.design/capture/lib.mjs`. Les scripts sont à lancer depuis le dossier de sortie voulu ou avec `OUT_DIR` absolu.
- Thème : `colorScheme` du contexte (réglage de l'app laissé sur « Système »). Langue : `fr-FR`.

## Couverture (par écran de `SCREENS.md`)

| # | Capturé | Fichiers / remarques |
|---|---|---|
| S01 | oui | 7 étapes + visite du Live (5 bulles) + reprise + récapitulatif. L'étape « compte » n'apparaît pas (backend non configuré dans la preview). |
| S02, S03, S04 | **partiel** | Seul l'état « comptes indisponibles dans cette version » (`-non-configure`) et « rien à importer ». Connexion e-mail / Google / Apple, erreur, chargement, lien invalide, import animé : **non capturés** (la variable `EXPO_PUBLIC_SUPABASE_URL` n'est pas prise en compte par la preview web ; il faudrait un backend ou un faux client d'auth). |
| S05 | oui | accueil, choix du circuit (feuille), premier lancement. GPS faible / bon et KartBox connectée : **non capturés** (pas de GPS ni de Bluetooth dans la preview). |
| S06 | oui | liste, bas de liste, vide, squelette. « Tirer pour rafraîchir » : non capturé (geste). |
| S07 | partiel | attente de la ligne, écart plus rapide (« delta vert »), flash de tour. « Plus lent » et « meilleur tour » **non capturés** : le simulateur rejoue la même trace, l'écart reste à ±0,01 s. |
| S08 | oui | résumé, réglages dépliés (haut/bas). |
| S09 | oui | détail (haut/bas), tour 2 sélectionné, squelette. |
| S10 | oui | comparaison de 2 tours (haut/bas). |
| S11 | partiel | tracé vu dans S09/S10/S13 (SVG « hors ligne », sans fond de carte : MapLibre est remplacé par un shim). Animation de dessin du tracé et secteurs colorés : non capturés. |
| S12 | oui | liste, vide, squelette. |
| S13 | oui | détail du circuit (haut/bas), éditeur (à pied / secteurs). Le fond de carte est vide dans la preview. |
| S14 | partiel | état initial et « Rechercher » (erreur « Bluetooth indisponible »). Trouvée / connectée / batterie : **non capturés** (aucun BLE en preview ; le guide d'appairage animé est dans S01-09). |
| S15 | partiel | feuille « Profil pilote ». Progression / records : voir `S13-circuit-detail` (graphe de progression, record) et `S06-sessions-liste` (carte record). |
| S16 | oui | simple, bas de page, « Avancé » ouvert. Section Compte : non capturée (backend). |
| S17 | oui | vide, ajout, formulaire rempli, liste. |
| S18, S19, S20 | oui | simulateur, permission arrière-plan, à propos (haut/bas). « Quoi de neuf » : **non capturé** (mode réservé aux utilisateurs existants après mise à jour). |
| S21 | oui | feuille de partage + carte seule (`S21-image-de-partage`, ratio 4:5 : la carte actuelle n'a ni format story 9:16 ni carré). |
| S22 | partiel | feuilles d'export et de renommage, toast « Annuler », erreur « session introuvable », squelettes (S06/S09/S12). |
| S23 | non | Les captures des stores sont produites par Maestro sur appareil (`store/screenshots/README.md`) ; leurs équivalents d'écran sont S07-S10, S13 et S21. |
| S24 | oui | `S24-icon`, `S24-android-icon-foreground`, `S24-android-icon-background`, `S24-splash-icon` : copies des fichiers de `app/assets/images` (pas de thème). |

## Limites de la preview à garder en tête pour comparer avec les « après »

- Cartes : pas de tuiles (SVG « vue hors ligne »).
- Graphes Skia : rendus en SVG, **état final** (les animations de tracé ne sont pas visibles).
- Police et ombres : rendu web, légèrement différent du natif iOS/Android.
- Les tips contextuels (`tip-*`) sont visibles sur les premiers écrans visités, comme pour un nouvel utilisateur.
- Sessions de test : trois à quatre sessions « simulation » sur le « Circuit de démonstration », dates du jour de la capture.
