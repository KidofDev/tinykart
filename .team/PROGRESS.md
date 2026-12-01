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
- [ ] Phase 1 — modèle de données (db : B1-B5)
- [ ] Phase 2 — Storage, Edge Functions, Realtime, Cron (api : A1-A8)
- [ ] Phase 3 — intégration app (client : K1-K4)
- [~] Phase 4 — CI/CD, environnements, sauvegardes, docs (ops : O1-O7 fusionnés, revus ; CI réelle à vérifier sur GitHub)
- [ ] Phase 5 — classements, karts de location, mode stand, amis (db B6, api A7-A8, client K5)
- [ ] Phase 6 — audit sécurité (architect), test de bout en bout, confidentialité, `.team/BACKEND_REPORT.md`

## Agents
| Agent | Branche | État |
|---|---|---|
| db | team/db | B1-B5 en cours |
| api | team/api | A0, A1, A3-A5 (code) en cours |
| client | team/client | K1-K3 en cours |
| ops | team/ops | O1-O7 fusionnés ; en attente (BACKEND_SETUP à compléter au fil des livraisons) |
