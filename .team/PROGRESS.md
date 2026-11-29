# Avancement

## Lead
- [x] Phase 0 — audit (`.team/AUDIT.md`), branche `rebuild`, import firmware
- [x] Phase 1 — stack, architecture, contrats (fichiers TS), settings, monorepo
- [x] Phase 2 — worktrees `../tinykart-<rôle>` + briefs
- [ ] Vague 1 : design, timing, hardware, app, release en parallèle
- [ ] Intégration vague 1 (merge, shims → vrais modules)
- [ ] Vague 2 : qa (revue + E2E) ; corrections
- [ ] Definition of Done

## Agents
| Agent | Branche | État | Tâche |
|---|---|---|---|
| design | rebuild-design | fusionné (67 tests) | design system, composants, icône |
| timing | rebuild-timing | fusionné (72 tests, 98,7 % couv.) | timing-core + tests + fixtures |
| hardware | rebuild-hardware | fusionné (34 + services testés) | protocole v1, firmware, BLE/GPS/hub |
| app | rebuild-app | en cours (reprise) | écrans, SQLite, export, simulateur |
| release | rebuild-release | fusionné (a202ed7) | en attente : MAJ CI firmware + captures après app |
| qa | rebuild-qa | en attente | après intégration vague 1 |
