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
| design | rebuild-design | interrompu (limite d usage), travail partiel sur la branche + non commité dans le worktree — relancer avec son brief | design system, composants, icône |
| timing | rebuild-timing | interrompu (limite d usage), travail partiel sur la branche + non commité dans le worktree — relancer avec son brief | timing-core + tests + fixtures |
| hardware | rebuild-hardware | interrompu (limite d usage), travail partiel sur la branche + non commité dans le worktree — relancer avec son brief | protocole v1, firmware, BLE/GPS/hub |
| app | rebuild-app | interrompu (limite d usage), travail partiel sur la branche + non commité dans le worktree — relancer avec son brief | écrans, SQLite, export, simulateur |
| release | rebuild-release | fusionné (a202ed7) | en attente : MAJ CI firmware + captures après app |
| qa | rebuild-qa | en attente | après intégration vague 1 |
