# Avancement — mission « backend » (Supabase)

Branche d'intégration : `backend` (depuis `redesign`). Mission : `MISSION.md`. Équipe : `docs/TEAM.md`, panes : `.team/PANES.md`, protocole : `.team/PROTOCOL.md`.
Faits vérifiés (règle 7) : `.team/BACKEND_DOCS.md`. Mission précédente « redesign » : `.team/archive/redesign/`.

## Mise en place
- [x] Règle 7 : doc Supabase vérifiée (`.team/BACKEND_DOCS.md`)
- [x] Outils : CLI Supabase 3.4.0 (devDependency), Deno 2.9.6, PGlite PostGIS + pgTAP ; pas de Docker (CI GitHub pour la vraie pile)
- [x] Briefs et tâches : db, api, client, ops ; team-up/team-down sur `backend`
- [x] Équipe lancée (ops, puis db/api/client après la Phase 0)

## Phases
- [x] Phase 0 — cadrage : `docs/backend/ARCHITECTURE.md`, `docs/backend/DATA_MODEL.md` (architect, modèle v2 validé ; contrat types.ts mis à jour)
- [x] Phase 1 — modèle de données : B1-B5 fusionnés (471 tests pgTAP)
- [~] Phase 2 — A0-A7 fusionnés (trace-format, socle, Storage, delete-account, export-data, verify-lap, storage-gc, page de suppression, cron) ; reste A8 + jobs classements/stand (après B6)
- [~] Phase 3 — K1-K3 fusionnés (synchro v2) ; K3bis, K4 en cours
- [~] Phase 4 — CI/CD, environnements, sauvegardes, docs (ops : O1-O7 fusionnés, revus ; CI réelle à vérifier sur GitHub)
- [~] Phase 5 — SQL B6 fusionné, protocole stand fusionné ; A8 (Realtime) et K5 (écrans) en cours
- [ ] Phase 6 — audit sécurité (architect), test de bout en bout, confidentialité, `.team/BACKEND_REPORT.md`

## Agents
| Agent | Branche | État |
|---|---|---|
| db | team/db | B1-B6 fusionnés ; B7 (e2e) en cours |
| api | team/api | A0-A7 + protocole stand fusionnés ; A8 en cours |
| client | team/client | K1-K3 fusionnés ; K3bis, K4, K5 |
| ops | team/ops | O1-O8 fusionnés ; O9 (comparaison des types) en cours |
