# Captures « après » (mission redesign, tâche D4)

Mêmes écrans, mêmes tailles et même recette que `.design/before/` (voir son README : preview web `preview-web-improve`
+ shim Skia `Group`, Edge piloté par `playwright-core`, `.design/capture/*.mjs`, `OUT_DIR=.design/after`).
Code photographié : branche `team/dev` après la fusion de `redesign` (D1 à D3 + écrans de `screens` S01-S04 / S12-S20),
commit `d296542` et suivants. Nommage identique : `S<nn>-<écran>[-<état>]-<sombre|clair>.png`, comparable un à un avec « avant ».

## Écrans refaits par `dev` (D3), à comparer avec `before/`

| # | Fichiers « après » | Ce qui change |
|---|---|---|
| S05 | `S05-accueil`, `-choix-circuit`, `-premier-lancement`, `-apres-onboarding` | salutation + date, carte « Source GPS », carte circuit avec tracé, carte record + badge ★, dernière session |
| S06 | `S06-sessions-liste`, `-vide`, `-squelette` | titre + « Records personnels : n circuits », puces 44 pt, cartes (meilleur temps en grand + badge + tracé) |
| S07 | `S07-live-attente`, `-plus-rapide`, `-flash-tour` | 3 panneaux de verre, jauge d'écart 24 graduations, étiquette ▲ / ▼, secteurs S1…Sn, chiffres blancs sous flash |
| S08 | `S08-resume-*` | héros cadré violet en cas de record, tuiles, coach avec jauge |
| S09 | `S09-detail-session`, `-tour-2`, `-secteurs`, `-squelette`, `S11-carte-detail` | vues Tour / Secteurs / Carte, tuiles Meilleur + V. max, `LapRow`, courbe de vitesse colorée |
| S10 | `S10-comparaison-tours*` | cartes par bloc, écart final |
| S22 | `S22-feuille-actions`, `-export`, `-renommer`, `-toast-annuler`, `-erreur-…` | feuille d'actions, toast `surfaceAlt` avec icône |
| S24 | `S24-icon`, `-android-icon-*`, `-splash-icon`, `-store-icon-512` | jauge delta centrée sur zéro (fichiers de `app/assets/images` et `assets/brand`) |

Les autres écrans (S01, S12-S21) sont ceux implémentés par `screens`.

## Non capturés (inchangé depuis « avant »)

Comptes S02-S04 (backend absent de la preview), GPS faible/bon et KartBox connectée (S05, S14), Live « plus lent » / « meilleur tour »
(S07), « Quoi de neuf » (S20), S23 (Maestro sur appareil), animations (tracé, jauges). Les limites de la preview (pas de fond de carte,
graphes Skia à l'état final) sont les mêmes qu'en « avant ».
