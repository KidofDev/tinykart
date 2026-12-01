# Tâches — dev

- [ ] D0 — Preview web opérationnelle + captures « avant » de chaque écran de `.design/SCREENS.md` (clair + sombre) → `.design/before/<S##>-<nom>-<clair|sombre>.png` (commit sur `team/dev`), plus `.design/before/README.md` (comment relancer la preview et les captures). Ne modifie pas encore l'interface. Quand c'est fini, poste le compte-rendu et attends D1 (tokens de la direction choisie).
- [ ] D1 — Tokens de la direction « Cockpit » dans le code : applique la section 8 de `.design/DIRECTION.md` à `app/src/design/tokens.ts` (+ polices, `radius.xs`, `liveColors`), remplace le `test.failing` du flash Live par un test de la règle « chiffres blancs », tests de contraste verts. Puis composant `SegmentedGauge` (delta 24 graduations × 0,05 s, batterie, signal, progression) avec tests.
- [ ] D1bis — Amendement DIRECTION §8 du 2026-12-01 : `liveFlashColors.faster = #0F7F46`, recalcul du contraste `liveColors.accent` sous flash à 0,9 (`FLASH_PEAK`), secteurs Live non interactifs (pas de bordure, trait 4 px sous l’actif).
- [ ] D1fix — Revue de D1 (reviewer) : (a) remettre un `test.failing` de RENDU sur LiveDisplay/LapFlash « chiffres blancs sous flash » jusqu’au branchement en D3 (la règle n’est pas appliquée à l’écran) ; (b) SegmentedGauge : `accessibilityLabel` obligatoire, `accessibilityValue.text` (« 12 % », delta signé « −0,10 s ») ; (c) `animateIn` seulement au montage ; (d) `Math.floor` partout pour `mid` ; (e) test sur `gaugeMetrics.liveHeight` et `liveGauge.off` exact ; (f) fond des sources d’icône `app/assets/brand-src` aligné sur #070B14 (ou remplacé en D4, à noter).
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

### [dev] D1 + D1bis — 2026-12-01
STATUS: DONE
TASK: D1, D1bis
CHANGED: app/src/design/tokens.ts (valeurs Cockpit §3-6, `radius.xs`, label +1.4, numericXL/L letterSpacing 0, `liveGlass`, `liveGauge`, `gaugeMetrics`, `liveFlashColors.faster #0F7F46`, `liveColors.neutral #070B14`), contract.ts (`radius.xs`), liveFigures.ts (`liveFigureColor`, `FLASH_WHITE_AT`), components/SegmentedGauge.tsx (+ `batteryGauge`, `signalGauge`, `deltaLit`, `levelLitCount`), index.ts, __tests__/tokens.test.ts (test.failing remplacé par 3 tests de la règle), __tests__/segmentedGauge.test.tsx (25 tests), README.md du design, app.json (backgroundColor/primaryColor/splash/adaptive → #070B14). Commit sur team/dev.
TESTS: ok — tsc, lint 0 warning, jest 561/561 (40 suites), test:static, prettier sur app/src/design et app.json. Aucun seuil de test modifié.
NOTE: écarts à connaître : (1) `liveColors.accent` = `#B3D6FF` et non `#A9D1FF` : à 0,9 de pic, `#A9D1FF` donnait 2,96:1 sous le flash cyan sur fond « plus rapide » (le test existant exige 3) ; `#B3D6FF` = 3,13 sous flash, 4,05 minimum à l'état stable, même teinte → `system` doit mettre `--live-accent:#B3D6FF` dans tokens.css (3 copies) et DIRECTION §3.4. (2) La règle « chiffres blancs » est un helper testé (`liveFigureColor`) mais **pas encore branchée** dans `LiveDisplay` (il faut passer l'opacité du flash au composant et animer la couleur de « meilleur » / « dernier ») : à faire avec la tâche Live. (3) Secteurs Live S1/S2/S3 non interactifs : `LiveDisplay` n'a pour l'instant qu'un libellé « Secteur N », pas de sélecteurs, donc rien à retirer ; la règle (sans bordure, trait 4 px sous l'actif) s'applique à la création des indicateurs, tâche Live. (4) `.design/system/tokens.css` n'est pas synchronisé avec (1).
