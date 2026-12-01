# Maquettes | après — écrans de `dev` (D5)

Planches : `COMPARE.html` (sombre) et `COMPARE-light.html` (clair), générées par `node .design/after/build-compare.mjs [light]`
(maquette `.design/mockups/png/S..-<thème>.png` à gauche, capture `.design/after/…` à droite, chemins relatifs).
États Live « plus rapide », « plus lent », « flash meilleur tour » : rendus du vrai `LiveDisplay` avec des props fixes par une route
de contrôle **non commitée** (`/zz-preview-live?state=…` dans la preview web), car le simulateur rejoue la même trace et l'écart reste à ±0,02 s.

## Écarts corrigés pendant D5

| Écran | Écart constaté | Correction |
|---|---|---|
| S07 Live | fond rouge avec « ▲ PLUS RAPIDE » (bruit de ±10 ms qui teintait tout l'écran) | zone morte unique `LIVE_DEADBAND_MS` = 25 ms (demi-graduation) : fond, étiquette ▲/▼ et jauge restent neutres ensemble |
| S07 Live | « Temps du tour » sans libellé | libellé remis (≥ 14 pt) |
| S07 Live | panneaux rétrécis au contenu, chiffres collés, « ÉCART » sur la bordure | panneaux pleine hauteur, delta ≥ 96 pt, répartition 3 / 2 du panneau central, jauge mémoïsée |
| S05 Accueil | « Appairer » écrasait le texte d'état ; astuce « détection auto » tronquée | bouton en tête de carte, texte court « Reconnu au départ », carte « première fois » cadrée en `accent`, Démarrer en `lg` |
| S06 Sessions | icône vide = chrono, simulateur en lien | icône drapeau, bouton secondaire pleine largeur |
| S08 Résumé | chiffre-clé en 112 pt, 3 tuiles | `numericL` (56), tuile V. max (grille 2 × 2), « Voir l'analyse » en `lg` |
| S09 Détail | titre en `display` sur 2 lignes, tuiles trop grandes, graphe de 180 pt, `session-more` = icône réglages | titre `title`, tuiles `M`, graphe de 110 pt, icône `more` (ajoutée à `.design/icons`), légende min/max de l'échelle de vitesse sous le graphe et la carte |

## Écarts restants (non corrigés, à arbitrer)

1. **Virgule décimale** : les maquettes écrivent `0:42,318` / `−0,214` ; l'app affiche `0:42.318` (format du contrat `@chrono/timing-core`
   `formatLap` / `formatDelta`, assertions de tests et de flows Maestro sur le point). Changement transverse : décision du lead.
2. **Live** : pas de batterie ni de vitesse dans `LiveDisplay` (la vitesse est dans la barre du bas de `LiveScreen`), bouton « Terminer »
   (appui long) dans cette barre et non dans le panneau de droite, pas de message « Record battu » sur le flash.
3. **Accueil** : pas de bouton réglages en haut à droite, pas de température dans la date.
4. **Détail** : en-tête de navigation par défaut (« Session ») au lieu d'un titre centré avec retour + partage ; pas d'« écart cumulé »
   dans la vue Secteurs ; cercle d'adhérence plus grand que dans la maquette.
5. **Résumé** : le nom du circuit reste en titre ; la progression est un `DeltaBadge` (pastille) et non une ligne de texte colorée.
6. **Puces** de filtre : la puce active porte une coche, la maquette non.
