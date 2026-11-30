# Avancement — mission « redesign » (refonte graphique)

Branche d'intégration : `redesign` (depuis `improve`). Mission : `MISSION.md`. Équipe : `docs/TEAM.md`, panes : `.team/PANES.md`.
Mission précédente (« improve ») : terminée, voir `.team/archive/improve/PROGRESS.md` et `IMPROVE_REPORT.md`.

## Mise en place
- [x] Skills globaux team-resume / team-up, hook SessionStart, ligne CLAUDE.md
- [x] Subagents `.claude/agents/` (architect, scout, test-runner, reviewer, doc-writer, fixer), settings (env, allow/deny)
- [x] `.team/` (PROTOCOL, PANES, USAGE, DECISIONS), scripts `team-up.ps1` / `team-down.ps1` (dry-run ok)
- [ ] `docs/TEAM.md` (doc-writer)

## Phases
- [x] Phase 0 — inventaire MCP (`.design/TOOLS.md`), liste des écrans (`.design/SCREENS.md`)
- [ ] Phase 0 — captures « avant » (dev, D0)
- [ ] Phase 1 — recherche (research, R1)
- [ ] Phase 2 — 3 directions (research, R2-R3) puis choix par architect
- [ ] Phase 3 — design system Figma (system)
- [ ] Phase 4 — maquettes (screens)
- [ ] Phase 5 — revue des maquettes (reviewer, architect)
- [ ] Phase 6 — implémentation (dev)
- [ ] Phase 7 — vérification, captures après, doc, REPORT

## Agents
| Agent | Branche | État |
|---|---|---|
| research | team/research | lancé (R1-R3) |
| dev | team/dev | lancé (D0) |
| system | team/system | après le choix de la direction |
| screens | team/screens | après le design system |
