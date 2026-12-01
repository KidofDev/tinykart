# Tâches — dev

- [ ] D0 — Preview web opérationnelle + captures « avant » de chaque écran de `.design/SCREENS.md` (clair + sombre) → `.design/before/<S##>-<nom>-<clair|sombre>.png` (commit sur `team/dev`), plus `.design/before/README.md` (comment relancer la preview et les captures). Ne modifie pas encore l'interface. Quand c'est fini, poste le compte-rendu et attends D1 (tokens de la direction choisie).
- [ ] D1 — Tokens de la direction « Cockpit » dans le code : applique la section 8 de `.design/DIRECTION.md` à `app/src/design/tokens.ts` (+ polices, `radius.xs`, `liveColors`), remplace le `test.failing` du flash Live par un test de la règle « chiffres blancs », tests de contraste verts. Puis composant `SegmentedGauge` (delta 24 graduations × 0,05 s, batterie, signal, progression) avec tests.
- [ ] D1bis — Amendement DIRECTION §8 du 2026-12-01 : `liveFlashColors.faster = #0F7F46`, recalcul du contraste `liveColors.accent` sous flash à 0,9 (`FLASH_PEAK`), secteurs Live non interactifs (pas de bordure, trait 4 px sous l’actif).
- [ ] D2 — Composants du design system dans le code (`app/src/design/components/**`, motion, icônes de `.design/icons/` dans `icons.ts`, polices) conformes à `.design/system/index.html` ; Gallery à jour ; table composant ↔ fichier (remplace Code Connect) dans `app/src/design/README.md`. **Compte-rendu dès D2 fusionnable** : screens attend D2 pour implémenter ses écrans.
- [ ] D3 — Écrans S05-S11 (Accueil, Sessions, Live, Résumé, Détail, Comparaison, Carte) selon `.design/mockups/` (accueil-sessions, live, analyse), Reduce Motion respecté.
- [ ] D4 — Nouvelle icône et splash (`.design/brand/` → `assets/brand`, `app.json`), captures « après » avec `.design/capture/*.mjs` → `.design/after/`.

## Comptes-rendus

### [dev] D0 — 2026-12-01
STATUS: DONE
TASK: D0
CHANGED: .design/before/ (146 PNG + README.md), .design/capture/*.mjs (scripts de capture réutilisables) — commit 95cf3b7 sur team/dev. Aucun fichier de app/ modifié (shims de preview non commités, retirés du worktree ; recette dans .design/before/README.md).
TESTS: sans objet (aucun code produit modifié) ; prettier OK sur les fichiers commités.
NOTE: captures clair/sombre, 390×844 et Live 844×390, de S01 à S22 + S24. Non capturés (détail dans le README) : connexion/erreur/chargement des comptes S02-S04 (backend absent de la preview, seul l'état « comptes indisponibles » est capturé), GPS faible/bon et KartBox connectée (S05, S14), Live « plus lent »/« meilleur tour » (S07), « Quoi de neuf » (S20), S23 (Maestro sur appareil), animations (tracé, graphes).
