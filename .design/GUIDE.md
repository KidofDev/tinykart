# Guide d'usage — design system « Cockpit »

Vitrine vivante : `.design/system/index.html` (bascule clair / sombre, tous les composants et états).
Valeurs : `.design/system/tokens.css` (même contenu que `.design/DIRECTION.md` §3-6 ; noms identiques à `contract.ts` / `tokens.ts`).
Icônes : `.design/icons/*.svg`. Marque : `.design/brand/`. Figma : voir `.design/FIGMA.md` (fichier partiel, quota atteint).

Les contrastes cités viennent de `.design/DIRECTION.md` (WCAG 2.x, calculés par script). Seuils : texte ≥ 4,5 ; grands chiffres, graphismes et limites d'interface ≥ 3.

## 1. Principes
1. **Un voyant, pas une lueur.** L'état se lit au contraste allumé / éteint. **Pas de halo, pas d'ombre colorée, pas de dégradé, pas de flou** (ni `BlurView`). Le « verre » du Live est un remplissage blanc 10 % + bordure blanche 22 %.
2. **La couleur ne porte jamais seule le sens.** Plus rapide / plus lent / meilleur tour ont un signe ou un glyphe : `−` / `+`, `▲` / `▼`, `★`. Onglet actif : accent + icône pleine + libellé gras.
3. **Aucune valeur en dur.** Couleurs, rayons, espacements, durées viennent des jetons.
4. **Chiffres lisibles sous vibration.** Barlow Condensed, `tabular-nums lining-nums`, approche 0 pour `numericXL` et `numericL`, signe moins typographique `−` (U+2212), virgule décimale.

## 2. Couleurs
| Rôle | Jeton | Règle |
|---|---|---|
| Fond / carte / carte alternée | `bg` / `surface` / `surfaceAlt` | Hiérarchie par la surface, pas par l'ombre (en sombre surtout). |
| Texte | `text` > `textDim` > `textFaint` | `textFaint` : grands textes, unités et limites d'éléments seulement (3,9 : 1 en clair sur `bg`). |
| Accent | `accent` (`#5AA8FF` sombre, `#0E5AA7` clair) | Actions, élément actif, sélection. Texte dessus : `onAccent`. Jamais pour le curseur de la carte. |
| Plus rapide / plus lent | `faster` / `slower` | Delta, écarts. Toujours accompagnés d'un signe. |
| Meilleur tour | `personalBest` | Badge ★ et ligne de tour. 52° d'écart de teinte avec `accent` : ne pas les mélanger. |
| Alerte / erreur | `warning` / `danger` | Texte, bord, icône. Signal GPS et batterie : `signalGood / Fair / Poor`. |
| Voile | `pressed` (appui), `scrim` (derrière une feuille) | `pressed` se superpose, il ne remplace pas la couleur. |
| Vitesse | `speedScale` ×7 | Du lent (bleu) au rapide (jaune pâle). Luminance strictement croissante, y compris pour les daltoniens : ne pas réordonner, ne pas assombrir. |
| Secteurs | `sectors` ×6 | Une couleur par secteur, jamais pour un état. |
| Bordures | `border` | **Décoratif** (1,4–1,6 : 1) : cartes, séparateurs. Toute limite d'élément interactif (champ, segmented, interrupteur éteint, puce non sélectionnée) = `textFaint`. |

Clair / sombre : même teinte et même structure ; les cartes et graphes sont sur `surface` en clair (le dernier palier clair de `speedScale` y a 3,37 : 1).

## 3. Typographie
Familles : Barlow Condensed (chiffres, titres d'affichage), Inter (texte), JetBrains Mono (coordonnées, MAC, versions).
`display` 36/40 · `title` 22/28 · `headline` 17/22 · `body` / `bodyStrong` 16/22 · `label` 12/16 majuscules +1,4 · `caption` 13/18 · `mono` 13/18 · `numericXL` 112/116 · `numericL` 56/60 · `numericM` 32/36 · `numericS` 20/24.
Chiffres qui changent en continu (Live, chrono) : `monospaceDigits`. Plafonds `maxFontSizeMultiplier` du code inchangés. Aucun texte sous 14 pt sur Live.

## 4. Espacements, rayons, cibles, ombres
- Grille de 4 pt. Marge d'écran 16, padding de carte 12, écart entre cartes 8, entre sections 24. Live : marge 16 + zone sûre, 12 entre panneaux.
- Rayons : `xs` 2 (graduations), `sm` 6 (champs, segmented), `md` 12 (cartes, boutons, verre), `lg` 20 (feuilles, haut seulement), `pill` (puces, badges).
- Cibles : 44 minimum (segmented, puces et onglets compris : `min-height` 44), boutons principaux 52 de haut. Sur Live : **64 pt pour les éléments interactifs** ; **44 pt pour un indicateur** non interactif (ex. secteurs S1/S2/S3), sans bordure de bouton.
- Ombres : cartes = niveau 0 (bordure, pas d'ombre). Niveau 1 menus et puces flottantes, 2 toasts, 3 feuilles. Ombres noires et neutres uniquement.

## 5. Composants
| Composant | Règles d'usage |
|---|---|
| **Bouton** | Primaire (une seule par écran), secondaire (bord `textFaint`), danger (confirmations destructives). États : défaut, pressé (voile `pressed`), désactivé (40 %), chargement (libellé conservé + roue), erreur (liseré `danger` 2 pt + libellé « Réessayer »). |
| **Icône-bouton** | 44 × 44 mini, `aria-label` obligatoire. |
| **Champ** | Bord `textFaint`, focus = bord et anneau `accent`, erreur = bord `danger` + message précédé de ▲, désactivé 40 %. Le libellé reste visible (pas de placeholder seul). |
| **Segmented / puce / interrupteur** | Bord `textFaint` ; sélection = remplissage `accent` (segmented) ou `accentSoft` + bord `accent` (puce) ; interrupteur éteint = bord `textFaint`. |
| **Barre d'onglets** | Pleine largeur, filet `border` en haut, pas de pilule flottante. Actif = accent + icône pleine + libellé gras ; libellé d'onglet 12 px minimum. |
| **Jauge segmentée** | Allumée = couleur sémantique (`faster`, `slower`, `accent`, `signal*`), éteinte = `surfaceAlt`, écart 2 pt, hauteur 6–16 pt, rayon `xs`. Delta : 24 graduations, 0,05 s chacune (saturation ±0,6 s), plus rapide à **droite**, plus lent à **gauche**, valeur chiffrée et ▲ / ▼ affichés à côté. Batterie, signal, progression : 5 à 16 graduations, l'état se lit au nombre allumé. Composant unique `SegmentedGauge`. |
| **Carte de session / tuile de stat** | `surface` plat + bordure 1 px, titre `headline`, chiffre `numericM`, libellé `label`. Meilleur temps accompagné du badge ★. |
| **Liste de tours** | Numéro `textDim`, temps `numericS`, écart signé coloré. Meilleur tour : fond `accentSoft` + ★ ; tour sélectionné : liseré `text` 2 pt. |
| **Carte du circuit** | Tracé coloré en `speedScale` + légende lent → rapide. Curseur et sélection en `text` avec liseré `bg` 2 pt, **jamais en `accent`** (les premiers paliers sont bleus). |
| **Graphes** | Vitesse en `speedScale` ; delta centré sur zéro (zone `faster` au-dessus, `slower` en dessous, ▲ / ▼ en légende) ; G en cercle de frottement. Axes en `border`, légendes en `textDim`. |
| **Feuille modale** | `lg` en haut, poignée `textFaint`, `scrim` derrière, ombre niveau 3. Actions : secondaire à gauche, principale ou danger à droite. |
| **Toast** | `surfaceAlt`, icône sémantique + texte, ombre niveau 2, 3 s ; ne porte jamais une action critique. |
| **État vide** | Icône `textFaint` 48, titre `headline`, une phrase, un bouton primaire. |
| **Squelette** | `surfaceAlt` → `pressed`, reflet 1,2 s ; fixe sous « réduire les animations ». |
| **Badges** | Pilule, glyphe + libellé en capitales `label`, bord et texte de la couleur sémantique sur `surfaceAlt`. |

## 6. Live (toujours sombre)
- Fond : `liveColors.neutral`, mélangé vers `faster` / `slower` (450 ms). Flash de ligne : `liveFlashColors` (faster `#0F7F46`, distinct de `liveColors.faster` `#0B7140` pour rester visible), **tous les chiffres blancs** sous le flash.
- Libellés ≥ 14 pt en `text` blanc (jamais `textDim` sur le verre au-dessus du vert : 4,14 : 1). Chiffres secondaires ≥ 32 pt, temps au tour 56 pt, delta ≥ 96 pt. Éléments interactifs 64 pt (indicateurs non interactifs : 44 pt, sans bordure de bouton).
- Graduations : `#FFFFFF` allumée / `#FFFFFF33` éteinte. **Aucune animation de jauge** : mise à jour instantanée, 10 Hz maximum.

## 7. Icônes
Grille 24, trait 1,75 pt, terminaisons et angles carrés, pleines seulement à l'état actif. Un point de 4 pt sert de voyant d'état. Pas d'icônes de marques. Limite connue : les formes viennent de `app/src/design/icons.ts`, seul le trait a changé ; à redessiner si l'on veut l'angle carré sur les arcs.

## 8. Mouvement
Durées : `fast` 150 (retour d'appui), `standard` 250 (entrées / sorties), `emphasis` 400 (meilleur tour, tracé), `live` 450. Courbes : `standard (0.2, 0, 0, 1)`, `decelerate (0, 0, 0, 1)`, `accelerate (0.3, 0, 1, 1)`.
Voyants qui s'allument (écrans calmes) : 100 ms par graduation, décalage 12 ms, total ≤ 400 ms. Tracé qui se dessine : durée du tour ÷ 20, bornée 600–1200 ms. « Réduire les animations » : jauges pleines d'un coup, tracé affiché, flash remplacé par un fondu de 150 ms.

## 9. Icône d'app
Jauge delta centrée sur zéro : 9 graduations, la centrale (zéro / ligne d'arrivée) plus haute et blanche, 4 allumées en `accent` à droite (plus rapide), 4 éteintes à gauche, sur `bg` sombre. Lisible à 29 px (la barre centrale reste visible). iOS 1024 sans transparence ; Android adaptative : fond uni 108 dp + premier plan contenu dans la zone sûre (66 dp) ; splash : motif seul, le fond est celui de l'écran (`bg`). Sources et PNG : `.design/brand/` (`make-icons.mjs` régénère les SVG).

## 10. À ne pas faire
Halo ou lueur autour de l'accent · dégradé ou flou · couleur seule pour un état · `border` pour délimiter un champ · `accent` pour le curseur de carte · chiffres serrés ou en police proportionnelle · texte < 14 pt sur Live · animation de jauge sur Live · réordonner `speedScale`.
