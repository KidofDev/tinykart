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
| design | rebuild-design | en cours | bugs qa : Segmented/SectionHeader testID, LiveDisplay a11y iOS, ThemeProvider contrôlé |
| timing | rebuild-timing | en cours (suivi) | delta contre le record personnel |
| hardware | rebuild-hardware | en cours | bugs qa : arrière-plan respectant le réglage, service premier plan KartBox, 3 mineurs |
| app | rebuild-app | en attente (après design/hardware) | bugs qa + revue design, Field→TextField, delta vs record |
| release | rebuild-release | en cours | bug qa vidéo Play, docs scripts, firmware.yml |
| qa | rebuild-qa | fusionné | revue finale après corrections |
