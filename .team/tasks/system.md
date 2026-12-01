# Tâches — system

- [ ] Y1 — Variables (couleurs clair/sombre, typo, espacements, rayons, ombres, mouvement)
- [ ] Y2 — Composants avec variantes et états
- [ ] Y3 — Icônes (Figma + SVG dans .design/icons/)
- [ ] Y4 — Icône d'app et splash
- [ ] Y5 — Page Guide

### Suite après blocage Figma (lead, 2026-12-01)
- [ ] Y2b — Composants en HTML : `.design/system/index.html` (+ `tokens.css` généré depuis `.design/DIRECTION.md`), toutes les familles avec variantes et états, clair/sombre (bascule), ouvrable dans le navigateur wmux.
- [ ] Y4b — Icône d’app finale (iOS 1024, Android adaptative premier plan/fond) + splash en SVG/PNG dans `.design/brand/`.
- [ ] Y5b — `.design/GUIDE.md` (règles d’usage composants et couleurs, dont « pas de halo »).
- [ ] Y6 — `.design/figma-replay/*.js` : les scripts `use_figma` des composants et du Guide, prêts à rejouer quand le quota Figma revient.
- [ ] Y7 — Corrections de la passe 1 de `.design/REVIEW.md` attribuées à system (Segmented/puces ≥ 44, onglet ≥ 12 px, icône d’app moins « signal réseau »), index.html et PNG de marque regénérés ; préviens screens si une classe change.
- [ ] Y8 — Amendement DIRECTION §8 du 2026-12-01 : `--flash-faster:#0F7F46` dans `.design/system/tokens.css`, `.design/mockups/assets/tokens.css` et index.html ; GUIDE §4 et §6 « 64 pt pour les éléments interactifs du Live, 44 pt pour un indicateur ».

## Comptes-rendus

### 2026-12-01 [system] — compte-rendu partiel
STATUS: BLOCKED
TASK: Y2 (partiel), Y4 (SVG seulement), Y5 (non fait) ; Y1 et Y3 DONE
CHANGED: .design/FIGMA.md, .design/icons/*.svg (38), .design/brand/*.svg (4) — commits c8d769b + suivant sur team/system
TESTS: sans objet (aucun code)
NOTE: `use_figma` renvoie « tool call limit on the Starter plan » : les écritures comptent aussi. Starter = 1 mode/collection → clair/sombre en deux collections. Détail et ids dans .design/FIGMA.md. Reste : ~14 familles de composants, frames d'icône dans Figma, page Guide (texte prêt dans ma session, sinon à rédiger en markdown dans .design/GUIDE.md). Les icônes gardent les formes de icons.ts, seul le trait change (1,75, angles carrés) ; l'icône d'app est un motif de jauge provisoire.

### 2026-12-01 [system] — Y2b, Y4b, Y5b, Y6
STATUS: DONE (avec limites ci-dessous)
TASK: Y2b, Y4b, Y5b, Y6
CHANGED: .design/system/{tokens.css,index.src.html,index.html,build.mjs}, .design/GUIDE.md, .design/brand/{make-icons.mjs,*.svg,*.png}, .design/figma-replay/{01-04,05,06a,06b,README.md,build-replay.mjs}
TESTS: sans objet (aucun code d'app). index.html rendu avec Edge headless en sombre et en clair : sections vérifiées à l'image jusqu'aux boutons/badges en clair, jusqu'aux cartes et à la section Live (coupée par la hauteur de capture) en sombre ; la section Live, les graphes et les retours n'ont pas été revus en clair. Scripts figma-replay : syntaxe vérifiée seulement.
NOTE: voir ci-dessous.
- Design system vivant : `node .design/system/build.mjs` régénère index.html (jetons + 38 icônes embarqués). Toutes les familles avec états, bascule clair/sombre. Polices chargées depuis Google Fonts (repli système hors ligne).
- Icône d'app : jauge montante de 7 graduations (5 allumées), PNG 1024 / adaptative 432 / splash 1024. Elle ressemble à un indicateur de réseau : à valider par l'utilisateur. Une première version (9 barres) ressemblait à une onde audio, je l'ai remplacée.
- Y6 : 01-04 déjà joués et rejouables ; 05, 06a, 06b NON TESTÉS. Pas de script pour barre d'onglets, liste de tours, carte de circuit, graphes, feuille, barre de delta, panneaux Live (référence HTML seulement).
- Les icônes gardent les formes de icons.ts (seul le trait change). Aucun appel Figma fait dans cette session.

### 2026-12-01 [system] — Y7
STATUS: DONE
TASK: Y7 (REVIEW.md passe 1, points 6, 7, 10)
CHANGED: .design/system/{index.src.html,index.html}, .design/mockups/assets/system.css (mêmes 3 règles), .design/brand/{make-icons.mjs,*.svg,*.png}, .design/GUIDE.md, .design/figma-replay/{build-replay.mjs,06a-app-icon.js}
TESTS: sans objet. Icône vérifiée en rendu à 29, 60 et 180 px (barre centrale blanche lisible à 29). Hauteurs 44 px des segmented/puces non mesurées dans un navigateur : lues dans le CSS (`min-height:44px`).
NOTE: aucune classe renommée, donc rien à changer côté screens ; `.seg button` et `.chip` font 44 px de haut (les maquettes qui les utilisent grandissent de ~7 à ~10 px, à re-capturer), `.tab` passe à 12 px / 16.
- Icône : jauge delta centrée sur zéro (barre centrale blanche haute, 4 graduations accent à droite, 4 éteintes à gauche), plus de « signal réseau ». Splash : motif seul agrandi sur le fond d'écran ; je n'ai pas ajouté de mot-symbole (illisible à ~96 pt, et la première tentative était coupée), donc la remarque « splash identique à l'icône sombre » est traitée seulement en partie : le motif est le même, le fond est celui de l'écran.
- Les PNG des maquettes (`.design/mockups/png/`) ne sont pas regénérés par moi : S24a et les écrans à segmented/puces demandent une nouvelle capture côté screens.

### 2026-12-01 [system] — Y8
STATUS: DONE
TASK: Y8
CHANGED: .design/system/{tokens.css,index.html}, .design/mockups/assets/tokens.css, .design/figma-replay/01-variables.js, .design/GUIDE.md (§4, §6), .design/FIGMA.md
TESTS: sans objet ; `grep 138A4E` ne trouve plus que DIRECTION.md et REVIEW.md (historique).
NOTE: `--flash-faster:#0F7F46` partout. La variable Figma `live/flash/faster` garde l'ancienne valeur (quota) : écart noté dans FIGMA.md. `index.src.html` ne contenait pas la valeur (jetons injectés par build.mjs).
