# Brief — agent `design` (design system, composants de base, icône, splash)

Worktree : `C:\Users\Quentin\Downloads\kartbox\kartbox\tinykart-design` · branche `rebuild-design`.
Lis d'abord `.team/briefs/_common.md`.

## Rôle
Créer l'identité visuelle et le design system de Chrono Karting, et les composants de base que l'agent `app` utilisera pour tous les écrans.

## Direction (de la mission)
- Inspiration **COROS** (densité de données maîtrisée, sombre par défaut, métriques lisibles d'un coup d'œil, typographie technique, sensation d'instrument de précision) et **Strava** (cartes d'activité : tracé + 3 chiffres clés, fil d'activités, records mis en avant, image de partage soignée) — **réinterprétées** : aucun logo, nom, pictogramme, illustration, orange Strava, rouge COROS, ni mise en page copiée.
- Ta **propre couleur d'accent** (évite orange et rouge comme accent ; le vert/rouge restent réservés au delta plus rapide/plus lent), ta grille, tes pictos (SVG maison via `react-native-svg`).
- Simple mais poussé : action principale évidente par écran, profondeur en un geste.
- **Chiffres tabulaires partout**, thème sombre (défaut) et clair, respect des tailles de texte système (`allowFontScaling`, plafond raisonnable pour les écrans Live), contrastes **AA**, cibles **44 pt**, haptique sur les événements clés.
- Écran Live : paysage, chiffres énormes lisibles à 1 m, fond qui passe au vert / rouge avec le delta.
- Garder la reconnaissance de l'ancienne appli : fond `#0B0D10`, icône actuelle `assets/brand/icon-512.png` comme point de départ (tu peux la redessiner).

## Périmètre
- Possède : `app/src/design/**`, `app/assets/images/**` (icône, icône adaptative Android, monochrome, splash, favicon), `app/assets/fonts/**`, i18n namespace `common`.
- Ne touche pas : `app/src/app/**`, `app/src/features/**`, `app.json` (si tu changes les noms de fichiers d'icône/splash, garde les chemins actuels d'`app.json` ou écris la demande dans ton rapport).

## À faire
1. **Tokens** (`app/src/design/tokens.ts`) : palettes sombre et claire conformes à `ThemeColors` (contrat `app/src/design/contract.ts`), échelle d'espacement (grille 4 pt), rayons, ombres/élévations, durées d'animation, échelle typographique (display / title / body / label / caption + **numeric XL/L/M/S**), `speedScale` (≥ 5 couleurs, lisible pour daltoniens — vérifie), couleurs de secteurs.
2. **Thème** : `ThemeProvider` + `useTheme(): Theme`, sombre par défaut, réglage utilisateur `system | dark | light` (expose `useThemePreference()` ; la persistance est faite par l'agent app via `SettingsRepo` : fournis juste un setter et une valeur initiale en prop).
3. **Polices** : choisis parmi les paquets installés `@expo-google-fonts/inter`, `@expo-google-fonts/jetbrains-mono`, `@expo-google-fonts/barlow-condensed` (ou les fontes système) ; fournis `useDesignFonts()` qui charge les polices ; `fontVariant: ['tabular-nums']` systématique sur les chiffres.
4. **Composants de base** (`app/src/design/components/`), tous typés, accessibles (`accessibilityRole`, `accessibilityLabel`, états), thémés, avec haptique optionnelle :
   `Screen` (safe area, scroll optionnel), `Text` (variantes), `NumericText` (tabulaire, ne tressaute pas, option `monospaceDigits`), `Button` (primary / secondary / ghost / danger, tailles, loading), `IconButton`, `Card`, `ActivityCard` (tracé SVG miniature + titre + date + 3 métriques), `Metric` (label + valeur + unité + delta optionnel), `DeltaBadge`, `ListItem`, `SectionHeader`, `Segmented`, `Toggle`, `Chip`, `Sheet` (bas d'écran, simple, Reanimated), `EmptyState`, `SignalIndicator` (none/poor/fair/good + Hz), `BatteryIndicator`, `Divider`, `Icon` (set de pictos SVG maison : chrono, drapeau, piste, secteur, boîtier, bluetooth, gps, batterie, réglages, partage, export, import, kart, météo, pneu, engrenage, trophée, carte, graphe, play, pause, stop, plus, chevrons, close, check, warning, info, trash, edit, voice).
   - `LiveDisplay` **composant de présentation** (pas de logique de chrono) pour l'écran Live : props `lapTimeMs`, `deltaMs`, `lastLapMs`, `bestLapMs`, `lapN`, `sector`, `signal`, `predictedMs` ; mise en page paysage, chiffres énormes, fond animé vert/rouge selon le delta (transition douce), mode portrait de repli. Le chrono qui tourne doit pouvoir être piloté par une **shared value Reanimated** (prop optionnelle) pour tourner à 60 fps sans re-rendu React.
   - `ShareCard` (composant de rendu pour l'image de partage : tracé, meilleur tour, circuit, date, 3 stats, marque de l'appli discrète) — l'agent app le capture avec react-native-view-shot.
5. `app/src/design/index.ts` ré-exporte tout. `app/src/design/README.md` : principes, couleur d'accent et pourquoi, grille, typographie, composants (props + exemples), règles d'accessibilité et contrastes mesurés (tableau des ratios).
6. **Assets** : icône 1024×1024 (`assets/images/icon.png`), icône adaptative Android (foreground/background/monochrome), `splash-icon.png`, favicon. Produis-les en **SVG source** (`app/assets/brand-src/*.svg`, commités) puis rasterise : utilise `@shopify/react-native-skia` hors appli n'est pas possible → écris un petit script Node (`app/assets/brand-src/render.mjs`) qui convertit les SVG en PNG avec ce qui est disponible (vérifie si `sharp` ou `@resvg/resvg-js` est déjà dans `node_modules` ; sinon génère les PNG par un encodeur PNG minimal écrit en JS qui dessine des formes simples — l'icône doit rester géométrique). Pas d'image générée par IA, pas d'emprunt.
7. Tests Jest (`@testing-library/react-native`) sur les composants clés (rendu, labels d'accessibilité, NumericText, DeltaBadge, LiveDisplay change de couleur selon le signe).
8. Un écran de démonstration interne **dans ton périmètre** : `app/src/design/Gallery.tsx` (composant, pas une route ; l'agent app pourra le monter dans un menu développeur).

## Critères de fin
- `cd app && npx tsc --noEmit && npx expo lint --max-warnings 0 && npx jest` verts ; prettier OK.
- Contrastes AA vérifiés (tableau dans le README), thèmes clair/sombre complets, tous les composants listés livrés.
- Icône, icône adaptative et splash présents aux chemins d'`app.json`. Tout commité sur `rebuild-design`.
