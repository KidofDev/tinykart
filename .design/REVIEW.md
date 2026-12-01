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

## Passe 2

**Verdict : À CORRIGER** (0 bloquant, 4 mineurs). Les 3 bloquants de la passe 1 sont levés. Vérifié sur S07a/e/f, S01a (clair), S05a, S13b, S24a (PNG regénérés) et dans `mockup.css`, `system.css`, `tokens.css`.

### Statut des points de la passe 1

1. **Levé** — S07 sélecteurs : `.secs span` à `min-height:44px`, sans bordure de bouton, courant en `tick-on`. Reste sous les 64 pt Live (voir N1).
2. **Levé** — S07e : « 0:42,189 » à 56 px, marge visible dans le panneau central.
3. **Levé** — « Terminer » sur une ligne, `.hold` 64 px, bordure 2 px `tick-on`, icône 32 px, barre de maintien 8 px visible en S07f.
4. **Levé** — S01a : un seul « Étape 1 sur 8 » + 8 segments ; segments éteints en `textFaint`. Les 3 traits internes (`.dots i`, `surfaceAlt`) restent à ~1,1:1 (voir N3).
5. **Levé** — S05a : « Ton record » sur une ligne, badge sous le chiffre, tracé contenu.
6. **Levé** — `.seg button` et `.chip` à `min-height:44px` (system.css l. 39 et 41).
7. **Levé** — `.tab` à 12 px (system.css l. 45).
8. **Levé** — profil de vitesse crédible (S13b : progression non monotone).
9. **Levé en partie** — S13b : une carte de session existe, mais elle est coupée par la barre d'onglets dans la capture (N4).
10. **Levé** — S24a : le pictogramme est une graduation centrée sur une ligne d'arrivée blanche (cohérent avec la jauge delta), plus de confusion avec l'icône de réseau. Le fond du splash reste `bg`, quasi identique au fond de l'icône sombre (mineur, system, non bloquant).

### Contrastes AA calculés (WCAG, rapport de luminance)

| Paire | Rapport | Seuil | Résultat |
|---|---|---|---|
| `textFaint` sombre `#7083A8` / `bg` | 5,16 | 3 (bordure) / 4,5 (texte) | OK |
| `textFaint` sombre / `surfaceAlt` | 4,22 | 3 / 4,5 | OK bordure, texte sous 4,5 |
| `textFaint` clair `#6A7898` / `bg` | 3,94 | 3 / 4,5 | OK bordure, **texte KO** |
| `textFaint` clair / `surfaceAlt` | 3,60 | 3 / 4,5 | OK bordure, **texte KO** |
| `live-text` blanc / `flash-faster` `#138A4E` | **4,40** | 4,5 (14 px) | **KO** de peu |
| blanc / `flash-neutral` | 4,57 | 4,5 | OK (marge faible) |
| blanc / `flash-best` | 5,85 | 4,5 | OK |
| blanc / `flash-slower` | 5,59 | 4,5 | OK |
| `warning` clair / `bg` | 5,64 | 4,5 | OK |
| `sector-2` clair / `surface` | 5,40 | 4,5 | OK |
| `textDim` clair / `surfaceAlt` | 5,78 | 4,5 | OK |
| `onAccent` / `accent` sombre | 7,57 | 4,5 | OK |

### Nouveaux problèmes

- N1. [mineur] `mockup.css` `.secs span` — 44 px conforme au minimum, mais DIRECTION §2.3 vise 64 pt en Live. Acceptable si purement informatifs (les noter tels quels dans DIRECTION) ; sinon passer à 64 px. — `screens`
- N2. [mineur] `tokens.css` `--flash-faster:#138A4E` — blanc 14 px à 4,40:1 (S07 flash plus rapide : libellés « Dernier/Meilleur/Prévu »). → assombrir à `#0F7F46` environ (≥ 4,5:1) ou passer ces libellés à 16 px gras. Aussi : `--textFaint` clair ne doit pas servir de couleur de texte (3,94:1), seulement de bordure/segment ; vérifier `lib.mjs` (2 usages `color:var(--textFaint)`) et `index.src.html` (2). — `system`
- N3. [mineur] `mockup.css` `.dots i` — traits inactifs en `surfaceAlt` (~1,1:1 sur `bg`), la même erreur que celle corrigée pour les 8 segments. → `textFaint`. — `screens`
- N4. [mineur] S13b — la carte de session est rognée par la barre d'onglets, il faut défiler pour la lire ; réduire la carte de progression ou la hauteur de la carte pour la montrer entière. — `screens`
- N5. [mineur] `mockup.css` l. 2-14 — couleurs en dur hors jetons (`#05070d`, `#C9D4EE`, `#26324F`, `#EEF3FF`, `#9FB0D0`, `#7083A8`, sur `.pg-h`, `.scr-h`, `.fig`, `.note-live`). Elles ne concernent que le fond de page de la planche (hors téléphone), mais l'en-tête du fichier affirme « uniquement avec les jetons ». → utiliser `var(--bg)`, `var(--text)`, `var(--textDim)`, `var(--textFaint)`, `var(--border)` ou corriger le commentaire. Le contenu des téléphones n'a aucune couleur en dur. — `screens`

## Validation architect

Date : 2026-12-01. **Verdict : VALIDÉES pour l'implémentation, sous réserve des mineurs N3 à N6 (chez `screens`) et du changement de jeton N2 (chez `system` et `dev`).** Aucun ne bloque le démarrage de `dev` : les règles qui font foi sont dans `.design/DIRECTION.md` (§2.3 et amendement du §8). Revu : REVIEW passes 1-2, DIRECTION, GUIDE, PNG S07a/c/e, S05a clair, S09a sombre, S14a clair, S24a.

- **N1 — tranché : acceptable.** Les S1/S2/S3 du Live sont des indicateurs du secteur courant (`LiveDisplay` n'a ni `onPress` ni sélection de secteur) : la règle 64 pt vise les cibles interactives. 44 pt suffisent, sans rôle bouton ni bordure. Règle écrite dans DIRECTION §2.3 et §6.
- **N6 (nouveau, mineur, `screens`)** — S07c/d/e : les secteurs inactifs ont un fond `--tick-off` sous du texte blanc 14 px dans un panneau de verre, soit **3,42:1 sur `live-faster`** (4,35 sur `live-slower`) à l'état stable, en roulant. → Secteurs inactifs sans remplissage (texte blanc sur le verre : 4,96 au minimum) + trait inférieur 4 px `--tick-off` ; secteur courant inchangé (fond `--tick-on`, texte `--live-neutral`).
- **N2 — tranché : `--flash-faster` / `liveFlashColors.faster` = `#0F7F46`.** Blanc dessus : 5,07:1 nu (était 4,40), 5,16:1 au pic 0,9 (`FLASH_PEAK`) sur le pire fond Live. Teinte 149° (vert « plus rapide »), luminance 1,20 × celle de `live-faster` `#0B7140` (le flash reste visible sur un fond déjà vert), très loin de `best` `#7446D6` (259°) et de `personalBest`. Précision : sous verre au pic, les libellés 14 px tombent à 4,29 (et à 3,95 pour `flash-neutral`) ; on l'accepte parce que le flash dure moins d'une seconde. Exigence retenue : 4,5 pour les libellés à l'état stable, 3 pour les chiffres sous flash. Un vert assez sombre pour tenir 4,5 sous verre (`#0D7842`) rendrait le flash invisible sur `live-faster` (1,10). Application : `system` (tokens.css ×2 + copie de `system/index.html`), `dev` (`tokens.ts`), puis regénération des PNG par `screens`.
- **Splash S24a — tranché : acceptable, pas de correction.** Fond du splash = `bg`, motif seul, sans plaque : c'est voulu (GUIDE §9). La continuité entre l'icône et le splash, puis entre le splash et le premier écran, évite un saut de couleur au lancement, et l'API SplashScreen d'Android 12+ pose de toute façon l'icône sur un fond uni. Le pictogramme (jauge centrée sur une ligne blanche) suffit à identifier l'app.
- Mineurs encore ouverts chez `screens` : N3 (`.dots i` en `textFaint`), N4 (S13b, carte rognée), N5 (couleurs en dur hors téléphone dans `mockup.css`), N6. Le `reviewer` les vérifie à la regénération, sans nouvelle validation architect sauf s'ils touchent aux jetons.
