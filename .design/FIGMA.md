# Figma

Compte : @kidof, plan Starter (siège Full). 20 appels MCP de lecture par mois ; écritures exemptes.

## Fichiers
| Fichier | Lien | Propriétaire des pages |
|---|---|---|
| Chrono Karting — Directions | https://www.figma.com/design/ip0TKsLQyz50fXltPFdElo | research : pages « Cockpit (A) », « Paddock (B) », « Laboratoire (C) » (Live paysage + détail de session sombre/clair). À reprendre par system / screens après le choix. |

| Chrono Karting — Design system | https://www.figma.com/design/RT8VgqRaLRkKTuwSSRK24E | system : « Design system », « Icônes », « Guide » |

## Budget de lectures (20 par mois)
| Date | Agent | Outil | Pourquoi |
|---|---|---|---|
- 2026-12-01 research : 0 lecture Figma (create_new_file, create_session, whoami, get_figma_skill et use_figma sont des écritures/exemptes).

## Design system — variables (Y1, 2026-12-01, system)
**Plan Starter = 1 seul mode par collection** (`addMode` : « Limited to 1 modes only »). Clair / sombre = deux collections aux noms de variables identiques : `Couleurs Sombre` (VariableCollectionId:1:3) et `Couleurs Clair` (1:37). Pour un écran clair, `screens` lie ses variables à `Couleurs Clair`, pour un sombre à `Couleurs Sombre`.
Autres collections (1 mode) : `Live` 1:71, `Espacements` 1:87, `Rayons` 1:100, `Mouvement` 1:106, `Typo` 1:114 (taille / interligne / approche par variante), `Ombres` 1:151. 150 variables, toutes avec portées explicites.
Ids couleurs, sombre : `color/bg` 1:4 … `color/scrim` 1:23 dans l'ordre bg, surface, surfaceAlt, border, text, textDim, textFaint, accent, onAccent, accentSoft, faster, slower, personalBest, warning, danger, signalGood/Fair/Poor, pressed, scrim ; speedScale/1-7 = 1:24-1:30 ; sectors/1-6 = 1:31-1:36. Clair : même ordre, +34 (bg 1:38 … sectors/6 1:70).
Lecture en code : `figma.variables.getLocalVariablesAsync()` via `use_figma` (exempt).

## Avancement fichier « Chrono Karting — Design system » (system, 2026-12-01)
**Limite atteinte : le plafond d'appels MCP du plan Starter a coupé `use_figma` (écritures comprises) pendant Y4/Y5.** Les écritures ne sont donc PAS exemptes en pratique.
Fait dans Figma : 8 collections / 150 variables (Y1) ; 12 styles de texte `type/*` ; pages « Design system », « Icônes », « Guide » ; page Design system : `Bouton` (set 1:208, 15 variantes Style × État), `Badge` (1:217, 4), `Jauge segmentée` (1:355, 10) ; page Icônes : 38 composants `icon/*` (ids 2:5 … 2:189), trait lié à `color/text`.
Pas fait dans Figma : autres composants (champs, onglets, barre de navigation, carte de session, tuile de stat, barre de delta, liste de tours, carte de circuit, graphes, feuille, toast, état vide, squelette), frames d'icône d'app / splash, contenu de la page Guide.
Styles de texte : display S:6d368f4a…, bodyStrong S:2ffeba2c…, label S:cb16ec5c… (liste complète via `getLocalTextStyles()`).

Écart connu (2026-12-01) : la variable `live/flash/faster` du fichier Figma vaut encore `#138A4E` ; la valeur retenue est `#0F7F46` (DIRECTION §8). `figma-replay/01-variables.js` est à jour ; à corriger dans Figma au retour du quota (mise à jour de la variable, un seul `use_figma`).
