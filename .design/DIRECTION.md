# Direction artistique retenue — A « Cockpit » (ajustée)

Date : 2026-12-01. Auteur : architect. Sources : `.design/RESEARCH.md`, `.design/DIRECTIONS.md`, esquisses `.design/directions/*.html`, `app/src/design/tokens.ts` et `contract.ts`.
Ce document fait foi pour la phase 3 (Figma, agent `system`) et la phase 6 (code, agent `dev`). Les noms de jetons sont ceux de `ThemeColors` / `DesignColors` : aucun renommage, seulement des valeurs et deux ajouts (`radius.xs`, jetons de jauge).

## 1. Choix et raisons (critères dans l'ordre de la mission)

| Critère | A Cockpit | B Paddock | C Laboratoire |
|---|---|---|---|
| 1. Lisibilité en piste (soleil, 1 m, vibrations) | **Meilleure.** Delta géant en Barlow Condensed (chiffres étroits = plus gros corps en paysage) + jauge segmentée lisible en vision périphérique, sans lire un chiffre, et robuste au flou de vibration (blocs discrets allumés / éteints, contraste ≥ 4:1). | Chiffres en JetBrains Mono : ~20 % plus larges à corps égal (0,6 em contre 0,5 em), donc delta plus petit ; colonne « feuille de chrono » en 12 px illisible à 1 m. | Tracé dans le Live = distraction ; pastille rose voisine du rouge « plus lent ». |
| 2. Clarté pour un débutant | Une jauge à barres se comprend sans apprentissage (comme une batterie ou un signal). | Bonne (deux colonnes). | Calques filtrables = outil d'expert. |
| 3. Originalité | La signature est la **jauge segmentée** sur panneaux de verre, pas la couleur. Aucun orange Strava, aucun rouge COROS, aucun motif RaceBox. | Forte, mais le clair crème chaud est le « look par défaut » que RESEARCH.md dit d'éviter. | Forte. |
| 4. Cohérence clair / sombre | Même teinte, même structure, contrastes symétriques (16,6 / 17,7). | Asymétrique : le jaune ne peut pas être un texte en clair (1,46:1), l'accent change de nature selon le thème. | Bonne. |
| 5. Faisabilité Expo / RN | Polices déjà installées, `accent` garde sa sémantique (texte, icône, remplissage), jauge = rangée de `View`. | Casse la sémantique de `accent` du contrat (il faudrait deux accents). | 4ᵉ famille (Space Grotesk), calques Skia filtrables, coût élevé. |

**Décision : A « Cockpit », sans emprunt à B ni à C.**

## 2. Ajustements imposés à la direction A

1. **Accent décalé vers le cyan historique** : `#5B9BFF` → `#5AA8FF` (sombre), `#1650C8` → `#0E5AA7` (clair). Raison : en clair, l'accent `#1650C8` (teinte 220°) n'était qu'à 38° du violet « meilleur tour » `#6A3BD0` (259°) ; « Tour 7 » et « ★ meilleur » se confondaient. Nouvel écart : 52° (sombre) / 49° (clair), même teinte (210-212°) dans les deux thèmes.
2. **Pas de halo, pas de dégradé, pas de flou.** Cartes à fond plat `surface` + bordure 1 px (le dégradé de 4 % des esquisses est supprimé). Le « verre » du Live = remplissage blanc 10 % + bordure blanche 22 %, sans `BlurView`. Aucune ombre colorée ni lueur autour de l'accent : la lumière d'un voyant = son contraste allumé / éteint. C'est le garde-fou contre le « néon sur noir ».
3. **Live, tailles minimales** (les esquisses mettaient 11 px et 26 px) : libellés ≥ 14 pt en `text` blanc (jamais `textDim` sur le verre au-dessus du vert : 4,14:1), chiffres secondaires ≥ 32 pt (`numericM`), temps au tour 56 pt (`numericL`), delta ≥ 96 pt (`numericXL` réduit à la largeur). Cibles **interactives** 64 pt (« Terminer », toute commande utilisable en roulant). *Amendement du 2026-12-01 (validation des maquettes)* : les indicateurs **non interactifs** du Live (secteur courant S1/S2/S3, état, batterie, signal) ne sont pas des cibles : hauteur ≥ 44 pt suffit, aucun rôle bouton (`accessibilityRole` texte, libellé « Secteur 2 sur 3 »), aucune bordure de bouton, aucun `onPress`. S'ils deviennent un jour appuyables, ils passent à 64 pt. Style : secteur courant = fond graduation allumée `#FFFFFF` + texte `liveColors.neutral` ; secteurs inactifs = **sans remplissage** (texte blanc directement sur le verre) + trait inférieur 4 pt graduation éteinte `#FFFFFF33`. Un remplissage `#FFFFFF33` sous un texte blanc 14 pt est interdit (3,42:1 sur verre au-dessus de `liveColors.faster`).
4. **Bordure fonctionnelle** : `border` (1,4-1,6:1) est décoratif (cartes, séparateurs). Toute limite d'élément interactif (champ, segmented, interrupteur éteint, puce non sélectionnée) utilise `textFaint` (4,73:1 / 4,42:1 sur `surface`, WCAG 1.4.11).
5. **Curseur et sélection sur la carte** en `text` (blanc / encre) avec liseré `bg` 2 px, jamais en `accent` : les premiers paliers de `speedScale` sont bleus.
6. **Onglet actif** = accent + icône pleine + libellé gras (jamais la couleur seule).
7. **Sous un flash de ligne, tous les chiffres sont blancs** (le chiffre « meilleur » ne passe plus en violet sur le flash violet) : rend sans objet le `test.failing` « personalBest ≥ 3:1 sous chaque flash » ; `dev` le remplace par un test de la règle.
8. **Chiffres sans approche négative** : `numericXL` et `numericL` passent à `letterSpacing: 0` (au lieu de −1 / −0,5) : sous vibration, des chiffres serrés fusionnent.
9. **Cartes et graphes sur `surface` en clair** : le dernier palier de `speedScaleLight` (`#A58A00`) n'a que 3,00:1 sur `bg` clair contre 3,37:1 sur `surface`. On ne l'assombrit pas (il casserait l'ordre de luminance en protanopie : vérifié).

## 3. Couleurs — table définitive

Contrastes WCAG 2.x calculés par script (même formule que `app/src/design/color.ts`), ordre : sur `bg` / `surface` / `surfaceAlt`. Seuils : texte ≥ 4,5 ; grands chiffres, graphismes et limites d'interface ≥ 3.

### 3.1 Thème sombre (`darkColors`)
| Jeton | Valeur | Contraste |
|---|---|---|
| `bg` | `#070B14` | — |
| `surface` | `#0F1626` | — |
| `surfaceAlt` | `#17203A` | — |
| `border` | `#26324F` | 1,55 / 1,42 (décoratif) |
| `text` | `#EEF3FF` | 17,71 / 16,25 / 14,49 |
| `textDim` | `#9FB0D0` | 8,99 / 8,25 / 7,36 |
| `textFaint` | `#7083A8` | 5,16 / 4,73 / 4,22 |
| `accent` | `#5AA8FF` | 7,95 / 7,29 / 6,50 |
| `onAccent` | `#04112B` | 7,57 sur `accent` |
| `accentSoft` | `#5AA8FF29` | aplati sur surface = `#1B2D49` : `text` 12,45, `accent` 5,59 |
| `faster` | `#34D399` | 10,24 / 9,39 / 8,38 |
| `slower` | `#FF6B5E` | 7,04 / 6,46 / 5,76 |
| `personalBest` | `#C29BFF` | 8,83 / 8,10 / 7,23 |
| `warning` | `#FFC44D` | 12,42 / 11,40 / 10,16 |
| `danger` | `#FF7070` | 7,31 / 6,71 / 5,98 |
| `signalGood` / `signalFair` / `signalPoor` | `#34D399` / `#FFC44D` / `#FF7070` | = faster / warning / danger |
| `pressed` | `#FFFFFF14` | aplati = `#222837` : `text` 13,25 |
| `scrim` | `#000000B3` | — |

### 3.2 Thème clair (`lightColors`) — « cockpit de jour »
| Jeton | Valeur | Contraste |
|---|---|---|
| `bg` | `#EEF2FA` | — |
| `surface` | `#FFFFFF` | — |
| `surfaceAlt` | `#E2E8F5` | — |
| `border` | `#C5CFE4` | 1,39 / 1,56 (décoratif) |
| `text` | `#0A1226` | 16,60 / 18,63 / 15,16 |
| `textDim` | `#4A5878` | 6,33 / 7,10 / 5,78 |
| `textFaint` | `#6A7898` | 3,94 / 4,42 / 3,60 (grands textes et limites seulement) |
| `accent` | `#0E5AA7` | 6,16 / 6,91 / 5,62 |
| `onAccent` | `#FFFFFF` | 6,91 sur `accent` |
| `accentSoft` | `#0E5AA71F` | aplati = `#E2EBF4` : `text` 15,45, `accent` 5,73 |
| `faster` | `#08713F` | 5,43 / 6,10 / 4,96 |
| `slower` | `#C2261D` | 5,22 / 5,85 / 4,76 |
| `personalBest` | `#6A3BD0` | 5,94 / 6,67 / 5,43 |
| `warning` | `#8A5300` | 5,64 / 6,33 / 5,15 |
| `danger` | `#B3261E` | 5,83 / 6,54 / 5,32 |
| `signalGood` / `signalFair` / `signalPoor` | `#08713F` / `#8A5300` / `#B3261E` | = faster / warning / danger |
| `pressed` | `#0A122614` | aplati = `#ECECEE` : `text` 15,79 |
| `scrim` | `#0A122699` | — |

### 3.3 `speedScale` (×7, lent → rapide) et `sectors` (×6) — valeurs inchangées
| | Valeurs | Sur `bg` | Sur `surface` |
|---|---|---|---|
| `speedScaleDark` | `#5A6CE0` `#3C8EE0` `#1FB0C8` `#2FC98E` `#8FDC45` `#E6E33A` `#FFF6B0` | 4,36 · 5,75 · 7,59 · 9,25 · 11,71 · 14,45 · 17,86 | 4,00 · 5,28 · 6,97 · 8,48 · 10,74 · 13,25 · 16,39 |
| `speedScaleLight` | `#3A2D96` `#2A4CAE` `#0D6AA3` `#08806E` `#3B8A24` `#7A8C00` `#A58A00` | 9,38 · 6,82 · 5,19 · 4,33 · 3,86 · 3,36 · 3,00 | 10,52 · 7,65 · 5,82 · 4,86 · 4,33 · 3,76 · 3,37 |
| `sectors` sombre | `#56B4E9` `#F0E442` `#E08CC0` `#2BC4A0` `#B9A7FF` `#E8EAED` | 8,53 · 14,88 · 8,14 · 8,91 · 9,40 · 16,33 | 7,82 · 13,65 · 7,46 · 8,17 · 8,63 · 14,98 |
| `sectors` clair | `#0072B2` `#7A6A00` `#A8507E` `#007A5A` `#5B47C8` `#4A4F57` | 4,62 · 4,81 · 4,55 · 4,76 · 5,89 · 7,35 | 5,19 · 5,40 · 5,10 · 5,34 · 6,60 · 8,24 |

Luminance strictement monotone en vision normale, protanopie, deutéranopie et tritanopie (matrices de Machado, vérifié) pour les deux échelles.

### 3.4 Live (toujours sombre) — `liveColors` / `liveFlashColors`
| Jeton | Valeur | Contraste (fond nu / sous verre blanc 10 %) |
|---|---|---|
| `liveColors.neutral` | `#070B14` (était `#0B0D10`, aligné sur `bg` sombre) | — |
| `liveColors.faster` / `slower` | `#0B7140` / `#A11F1A` (inchangés) | — |
| `liveColors.text` | `#FFFFFF` | neutre 19,68 / 15,69 · faster 6,09 / 4,96 · slower 7,70 / 6,44 |
| `liveColors.textDim` | `#E6EBF0` | faster 5,07 / 4,14 (grands chiffres seulement sur verre) |
| `liveColors.personalBest` | `#D9C2FF` | min 3,80 / 3,10 (≥ 32 pt) |
| `liveColors.accent` | `#B3D6FF` (était `#8FE3FF` ; `#A9D1FF` donnait 2,96:1 sous flash à 0,9, amendé par dev le 2026-12-01) | min 4,05 à l'état stable ; sous flash à 0,9 : min 3,13 |
| `liveFlashColors` | faster **`#0F7F46`** (était `#138A4E`, 2026-12-01), slower `#C62A22`, best `#7446D6`, neutral `#1C7EA8` | blanc sur flash nu à 100 % : 5,07 · 5,59 · 5,85 · 4,57 ; au pic `FLASH_PEAK` 0,9 sur le pire fond Live : 5,16 · 5,77 · 6,14 · 4,71 |
| Verre (panneau) | fond `#FFFFFF1A`, bordure `#FFFFFF38`, rayon `md` | — |
| Graduation allumée / éteinte | `#FFFFFF` / `#FFFFFF33` | allumée contre éteinte : neutre 11,04 · faster 4,04 · slower 5,16 |

## 4. Jauge segmentée (signature)
- Composant unique `SegmentedGauge` (rangée de `View`, pas de Skia) : `segments`, `value` (0-1) ou `delta` centré sur zéro, `tone`.
- Delta : 24 graduations, 12 de chaque côté du zéro, 0,05 s par graduation (saturation ±0,6 s) ; se remplit **à droite si plus rapide, à gauche si plus lent** (règle existante) ; le signe et ▲/▼ restent affichés à côté.
- Batterie, signal GPS, progression du tour : 5 à 16 graduations ; l'état se lit au nombre de graduations allumées, la couleur confirme.
- Dans l'app : allumée = couleur sémantique (`faster`, `slower`, `accent`, `signal*`), éteinte = `surfaceAlt` ; écart 2 pt, hauteur 6 à 16 pt, rayon `xs` (2).

## 5. Typographie
Familles (déjà installées, rien de nouveau à charger) : `@expo-google-fonts/barlow-condensed` 600 / 700 (chiffres, titres d'affichage), `@expo-google-fonts/inter` 400 / 500 / 600 / 700 (texte), `@expo-google-fonts/jetbrains-mono` 500 (coordonnées, identifiants, journaux). Repli si les polices ne chargent pas : police système (`System` iOS, `sans-serif-condensed` Android pour les chiffres) ; la mise en page tient grâce à `NumericText monospaceDigits`.
Chiffres : toujours `fontVariant: ['tabular-nums', 'lining-nums']` ; chiffres qui changent en continu (Live, chrono) = `monospaceDigits`. Signe moins typographique `−` (U+2212), virgule décimale en français.

| Variante | Famille | Corps / interligne | Approche | Usage |
|---|---|---|---|---|
| `display` | Barlow Condensed 700 | 36 / 40 | +0,2 | titre d'écran (nom du circuit) |
| `title` | Inter 700 | 22 / 28 | −0,2 | titre de section, feuille |
| `headline` | Inter 600 | 17 / 22 | 0 | titre de carte, ligne principale |
| `body` / `bodyStrong` | Inter 400 / 600 | 16 / 22 | 0 | texte courant |
| `label` | Inter 600, capitales | 12 / 16 | **+1,4** (0,12 em, était 0,8) | intitulés de tuiles et de cartes |
| `caption` | Inter 400 | 13 / 18 | 0 | métadonnées |
| `mono` | JetBrains Mono 500 | 13 / 18 | 0 | coordonnées, MAC, versions |
| `numericXL` | Barlow Condensed 700 | 112 / 116 | **0** (était −1) | delta Live (réduit à la largeur, ≥ 96) |
| `numericL` | Barlow Condensed 600 | 56 / 60 | **0** (était −0,5) | temps au tour Live, chiffre-clé de résumé |
| `numericM` | Barlow Condensed 600 | 32 / 36 | 0 | panneaux latéraux Live, tuiles de stats |
| `numericS` | Barlow Condensed 600 | 20 / 24 | 0 | listes de tours, secteurs |
Plafonds `maxFontSizeMultiplier` inchangés. Live : libellés = `label` à 14 pt, aucun texte < 14 pt.

## 6. Espacements, rayons, cibles, ombres
- Grille de 4 pt (`space(n) = 4n`) : marge d'écran 16, padding de carte 12, écart entre cartes 8, entre sections 24 ; Live : marge 16 + zone sûre, écart entre panneaux 12.
- Rayons : `xs 2` (**ajout** : graduations), `sm 6` (champs, segmented, badges carrés), `md 12` (cartes, boutons, panneaux de verre), `lg 20` (feuilles, haut seulement), `pill 999` (puces, badges). Barre d'onglets pleine largeur avec filet `border` en haut (pas de pilule flottante : signature de B).
- Cibles : `HIT 44` partout, 64 sur Live pour tout élément interactif (indicateurs non interactifs du Live : ≥ 44, voir §2.3) ; boutons principaux 52 de haut.
- Ombres : recettes `elevation` actuelles inchangées. Cartes = niveau 0 (bordure, pas d'ombre) dans les deux thèmes ; niveau 1 = menus et puces flottantes, 2 = toasts, 3 = feuilles. En sombre, la hiérarchie passe par `surface` → `surfaceAlt`, pas par l'ombre.
- Icônes : grille 24, trait 1,75 pt, terminaisons et angles carrés, pleines seulement à l'état actif ; un point de 4 pt sert de « voyant » d'état.

## 7. Mouvement
- Durées (inchangées) : `instant 0`, `fast 150` (retour d'appui), `standard 250` (entrées / sorties), `emphasis 400` (meilleur tour, tracé), `live 450` (fond Live). Courbes : `standard (0.2, 0, 0, 1)`, `decelerate (0, 0, 0, 1)`, `accelerate (0.3, 0, 1, 1)`.
- « Les voyants s'allument » (écrans calmes) : chaque graduation en fondu de 100 ms, décalage 12 ms, de gauche à droite (ou depuis le zéro pour le delta) ; total ≤ 400 ms. **Sur Live : aucune animation de jauge**, mise à jour instantanée, au plus 10 Hz.
- Tracé qui se dessine : durée = temps du tour ÷ 20, bornée à 600-1200 ms, courbe `standard`, sur le thread UI (`strokeDashoffset`, décision motion du 30/11).
- Flash de ligne, haptique, barre de delta : décisions motion existantes conservées, chiffres blancs sous le flash (ajustement 7).
- « Réduire les animations » : jauges pleines d'un coup, tracé affiché d'emblée, flash remplacé par un fondu de 150 ms.

## 8. À faire par rôle
- `system` (Figma) : variables couleur modes clair / sombre avec les noms ci-dessus, + collection `live` ; composant `SegmentedGauge` (delta, batterie, signal, progression) avec états ; règles 2 à 6 dans la page « Guide ».
- `dev` (phase 6) : modifier les valeurs de `tokens.ts` (accent, fonds, `liveColors.neutral` / `accent`, `label.letterSpacing`, `numericXL/L.letterSpacing`, `radius.xs`) ; `tokens.test.ts` doit rester vert sans changer ses seuils.

### Amendement du 2026-12-01 (validation des maquettes, architect)
- **Flash « plus rapide »** : `liveFlashColors.faster = '#0F7F46'` (au lieu de `#138A4E`). Teinte 149° (vert, inchangée à 1° près : se lit toujours « plus rapide ») ; distinct de `liveColors.faster` `#0B7140` (rapport de luminance 1,20 : le flash reste visible sur un fond déjà vert ; une valeur plus sombre comme `#0D7842` tomberait à 1,10, flash invisible) ; sans confusion avec `best` `#7446D6` (259°) ni `personalBest` `#D9C2FF`. Blanc dessus : 5,07:1 nu à 100 %, 5,16:1 au pic 0,9 sur le pire fond Live.
- **Règle de mesure sous flash** : blanc sur flash nu à 100 % ≥ 4,5 (cas des maquettes) ; au pic, sous verre, seuls les chiffres (≥ 32 pt) doivent tenir 3:1 (4,29 pour faster, 3,95 pour neutral). Le flash est transitoire (< 1 s) : les libellés 14 pt sont exigés à 4,5 sur l'**état stable** (fond Live + verre : 4,96 au minimum).
- **Correction** : le pic réel du flash est `FLASH_PEAK = 0,9` (`features/live/LapFlash.tsx`), pas 85 % : la mention « sous flash à 85 % » de la ligne `liveColors.accent` (§3.4) est à recalculer à 0,9 par `dev` (test existant).
- `dev` : `app/src/design/tokens.ts` → `liveFlashColors.faster: '#0F7F46'` (`liveColors.faster` inchangé) ; vérifier que `tokens.test.ts` (bloc « Live lap flash ») et `liveMotion.test.tsx` restent verts sans toucher aux seuils ; secteurs du Live selon §2.3 (non interactifs).
- `system` : `--flash-faster:#0F7F46` dans `.design/system/tokens.css`, `.design/mockups/assets/tokens.css` et la copie en ligne de `.design/system/index.html` ; GUIDE §4 et §6 : « 64 pt pour les éléments interactifs du Live ».
- `screens` : regénérer les PNG (S07, `motion.html`) après le changement de jeton ; secteurs inactifs selon §2.3 (N6).

### Amendement du 2026-12-01 (revue finale, architect) — Notation des temps
Tous les temps chronométriques (tour, delta, secteur, théorique, record, horloge Live) s'écrivent avec un **point**, en français comme en anglais (`0:42.318`, `−0.214`) : notation du chronométrage sport auto, format unique du contrat `@chrono/timing-core` (`formatLap` / `formatDelta`) et de `design/format.ts`. Pas de formatage selon la locale pour ces valeurs. Les grandeurs non chronométriques restent localisées (`96,4 km/h`, `1,04 km`). Les virgules des maquettes sont une erreur des maquettes, pas de l'app. Voir `.design/FINAL_REVIEW.md` §2.
