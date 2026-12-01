# Tâches — dev

- [ ] D0 — Preview web opérationnelle + captures « avant » de chaque écran de `.design/SCREENS.md` (clair + sombre) → `.design/before/<S##>-<nom>-<clair|sombre>.png` (commit sur `team/dev`), plus `.design/before/README.md` (comment relancer la preview et les captures). Ne modifie pas encore l'interface. Quand c'est fini, poste le compte-rendu et attends D1 (tokens de la direction choisie).
- [ ] D1 — Tokens de la direction « Cockpit » dans le code : applique la section 8 de `.design/DIRECTION.md` à `app/src/design/tokens.ts` (+ polices, `radius.xs`, `liveColors`), remplace le `test.failing` du flash Live par un test de la règle « chiffres blancs », tests de contraste verts. Puis composant `SegmentedGauge` (delta 24 graduations × 0,05 s, batterie, signal, progression) avec tests.

## Comptes-rendus
