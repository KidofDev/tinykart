# Revue des maquettes (phase 5)

## Passe 1

**Verdict : À CORRIGER** (3 bloquants, 7 mineurs). Base solide : tokens respectés (une seule teinte hors jeton à vérifier dans `mockup.css`), Live conforme sur les points majeurs (delta 96 px, panneaux 32 px, 56 px, libellés 14 px, chiffres blancs sous flash, sans halo ni dégradé), pas de ressemblance gênante avec Strava, COROS ou RaceBox. Revue faite sur S07a-f, S05a, S06a, S09a, S10a, S14a, S01a/c, S13b, S21a, S22c, S24a et le CSS.

### Bloquants

1. [bloquant] S07a-f, `mockup.css` `.secs span` et `screens-b.mjs` — les sélecteurs de secteur S1/S2/S3 font ~28 px de haut (padding 4 px, ligne 18 px) : sous la cible Live de 64 pt (DIRECTION §2.3 et §6) et sous les 44 pt minimum. Leur bordure est `--glass-border` (blanc 22 %), pas `textFaint` (règle 4). → Hauteur ≥ 44 (idéalement 64), bordure d'élément interactif conforme ; sinon, s'ils sont purement informatifs, les rendre sans bordure de bouton. — `screens`
2. [bloquant] S07e (flash meilleur tour) — « 0:42,189 » en 96 px remplit toute la largeur du panneau central (aucune marge, risque de coupe avec une police de repli) ; DIRECTION impose « réduit à la largeur ». → Passer ce cas à `numericL` (56) comme le temps au tour, ou prévoir un `fit-to-width` avec marge de 12 px dans le gabarit. — `screens`
3. [bloquant] S07a-f, bouton « Maintenir pour terminer » — bordure verre au lieu de `textFaint` (élément interactif), libellé 14 pt sur deux lignes dans un panneau de 200 px, icône 24 px peu lisible sur le verre ; la jauge de progression de maintien (S07f) fait 4 px. → Bordure `textFaint` ou blanc plein, libellé sur une ligne (« Terminer », maintien indiqué par l'icône), barre de progression ≥ 8 px. — `screens`

### Mineurs

4. [mineur] S01a-c et tous S01 (`screens-a.mjs` l. 16-18) — trois indicateurs contradictoires : « Écran 1 sur 3 », une barre de 8 segments (1/8) et 3 petits traits. → Un seul indicateur cohérent avec le texte ; segments éteints en clair (`surfaceAlt` sur `bg`, ~1,1:1) quasi invisibles : utiliser `textFaint` à 3:1. — `screens`
5. [mineur] S05a (clair et sombre) — le libellé « TON RECORD À KARTING DES PINS » passe sur deux lignes à côté du badge ; le tracé de la carte « dernière session » est coupé au bord droit. → Libellé court (« Ton record »), badge sous le chiffre, tracé contenu dans son cadre (viewBox). — `screens`
6. [mineur] `system.css` `.seg button` (≈ 37 px) et `.chip` (≈ 34 px) — cibles tactiles sous 44 pt (S09a segmented Tour/Secteurs/Carte, filtres). → `min-height: 44px` ; badge `.badge` 12 px acceptable seulement s'il n'est pas interactif. — `system`
7. [mineur] `system.css` `.tab` — libellé d'onglet 11 px, plus petit que `caption` (13) et que tout le reste de la hiérarchie. → 12 px minimum (`label` sans capitales) ou 13 px ; hauteur 56 px ok. — `system`
8. [mineur] S09a, S10a, S13b, S01c — courbes de vitesse en sinusoïde parfaite et graphe « progression » générique : peu crédibles comme données de karting, ce qui affaiblit la démonstration de l'échelle de vitesse. → Profil réaliste (freinages et accélérations, creux en virage). — `screens`
9. [mineur] S13b — la section « Sessions sur ce circuit » est vide sous son titre (aucune ligne ni état vide). → Ajouter deux lignes de session ou un état vide. — `screens`
10. [mineur] S24a — l'icône (barres croissantes sur fond carré sombre) évoque le pictogramme universel de réseau mobile/signal : peu distinctive, et le fond du splash est identique à l'icône sombre. → Ajouter un élément propre (ligne d'arrivée, graduation centrée sur zéro comme la jauge delta) ; vérifier la lisibilité à 29 px. — `system`

## Passe 1 — réponses screens

1. **Corrigé** (S07) — sélecteurs de secteur : 44 px de haut, sans bordure de bouton (indicateurs informatifs : fond `tick-off`, secteur courant plein blanc).
2. **Corrigé** (S07e) — « 0:42,189 » passe à `numericL` (56) : plus de risque de coupe.
3. **Corrigé** (S07a-f) — « Maintenir pour terminer » devient « Terminer » sur une ligne, icône 32 px, bordure blanche pleine 2 px, barre de maintien 8 px.
4. **Corrigé** (S01) — un seul indicateur « Étape n sur 8 » + 8 segments ; segments éteints en `textFaint`. Les 3 traits restent comme pagination interne des écrans de bienvenue (sans texte « Écran n sur 3 »).
5. **Corrigé** (S05) — libellé « Ton record », badge sous le chiffre dans la carte de session (tracé plus coupé).
6. et 7. **Fait par system**, fusionné ; PNG regénérés avec le nouveau `system.css`.
8. **Corrigé** — profil de vitesse avec freinages vifs et reprises progressives (5 virages), delta cumulé moins régulier. Le graphe de progression est inchangé (déjà non monotone).
9. **Corrigé** (S13b) — deux sessions sous « Sessions sur ce circuit ».
10. **Hors périmètre** (system : icône).

Regénération : `node .design/mockups/build.mjs && node .design/mockups/shot.mjs` (191 PNG).
