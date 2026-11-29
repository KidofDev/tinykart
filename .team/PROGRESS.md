# Avancement

## Lead
- [x] Phase 0 — audit (`.team/AUDIT.md`), branche `rebuild`, import firmware
- [x] Phase 1 — stack, architecture, contrats (fichiers TS), settings, monorepo
- [x] Phase 2 — worktrees `../tinykart-<rôle>` + briefs
- [x] Vague 1 : design, timing, hardware, app, release en parallèle
- [x] Intégration vague 1 (merge, shims → vrais modules) — npm run ci vert, 308 tests, expo-doctor 20/20
- [ ] Vague 2 : qa (revue + E2E) ; corrections
- [ ] Definition of Done

## Agents
| Agent | Branche | État | Tâche |
|---|---|---|---|
| design | rebuild-design | en cours (suivi) | TextField, mock Reanimated, revue visuelle |
| timing | rebuild-timing | en cours (suivi) | delta contre le record personnel |
| hardware | rebuild-hardware | fusionné (34 + services testés) | protocole v1, firmware, BLE/GPS/hub |
| app | rebuild-app | fusionné (202 tests) | en attente des bugs qa |
| release | rebuild-release | fusionné (a202ed7) | en attente : MAJ CI firmware + captures après app |
| qa | rebuild-qa | en cours | revue complète, Maestro, BUGS.md |
