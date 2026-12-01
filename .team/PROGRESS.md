# Avancement — mission « redesign » (refonte graphique)

Branche d'intégration : `redesign` (depuis `improve`). Mission : `MISSION.md`. Équipe : `docs/TEAM.md`, panes : `.team/PANES.md`.
Mission précédente (« improve ») : terminée, voir `.team/archive/improve/PROGRESS.md` et `IMPROVE_REPORT.md`.

## Mise en place
- [x] Skills globaux team-resume / team-up, hook SessionStart, ligne CLAUDE.md
- [x] Subagents `.claude/agents/` (architect, scout, test-runner, reviewer, doc-writer, fixer), settings (env, allow/deny)
- [x] `.team/` (PROTOCOL, PANES, USAGE, DECISIONS), scripts `team-up.ps1` / `team-down.ps1` (dry-run ok)
- [x] `docs/TEAM.md` (doc-writer)

## Phases
- [x] Phase 0 — inventaire MCP (`.design/TOOLS.md`), liste des écrans (`.design/SCREENS.md`)
- [x] Phase 0 — captures « avant » : 146 PNG `.design/before/` (manques listés dans son README)
- [x] Phase 1 — recherche (research, R1) — mergé, agent fermé (team-down testé)
- [x] Phase 2 — direction A « Cockpit » choisie par architect (`.design/DIRECTION.md`)
- [x] Phase 3 — design system : Figma partiel (variables, icônes, Bouton/Badge/Jauge) + HTML complet `.design/system/` (Figma épuisé)
- [x] Phase 4 — maquettes HTML (`.design/mockups/`, 191 PNG, prototype, motion, stores)
- [x] Phase 5 — revue des maquettes : 2 passes reviewer, validée par architect (mineurs N3-N6 en cours)
- [ ] Phase 6 — implémentation (dev + screens) : D1 jetons + SegmentedGauge fusionnés (570 tests) ; D2 composants fusionnés (595 tests) ; C9-C12 (screens) et D2fix, D3, D4 icône/splash (dev) fusionnés : 608 tests, lint, typecheck, prettier, test:static verts ; D4 captures « après » en cours
- [ ] Phase 7 — vérification, captures après, doc, REPORT

## Agents
| Agent | Branche | État |
|---|---|---|
| research | team/research | terminé, mergé, fermé |
| dev | team/dev | D0 fusionné, D1 en cours |
| system | team/system | terminé (Y1-Y8), fusionné, fermé |
| screens | team/screens | terminé (C1-C12), fusionné, fermé |
