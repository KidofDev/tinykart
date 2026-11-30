# Avancement

## Lead
- [x] Phase 0 — audit (`.team/AUDIT.md`), branche `rebuild`, import firmware
- [x] Phase 1 — stack, architecture, contrats (fichiers TS), settings, monorepo
- [x] Phase 2 — worktrees `../tinykart-<rôle>` + briefs
- [x] Vague 1 : design, timing, hardware, app, release en parallèle
- [x] Intégration vague 1 (merge, shims → vrais modules) — npm run ci vert, 308 tests, expo-doctor 20/20
- [x] Vague 2 : qa (revue + E2E) — 0 bloquant, 5 majeurs, 14 mineurs + 8 design
- [ ] Vague 3 : corrections (design, hardware, release ∥, puis app), revue finale qa
- [ ] Definition of Done

## Agents
| Agent | Branche | État | Tâche |
|---|---|---|---|
| design | rebuild-design | fusionné (bugs qa corrigés) | — |
| timing | rebuild-timing | en cours (suivi) | delta contre le record personnel |
| hardware | rebuild-hardware | fusionné (bugs qa corrigés) | — |
| app | rebuild-app | en cours | 16 bugs + intégrations (arrière-plan, TextField, thème, delta vs record) |
| release | rebuild-release | fusionné (bug qa corrigé) | — |
| qa | rebuild-qa | fusionné | revue finale après corrections |
