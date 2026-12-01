# Protocole d'équipe (mission « backend »)

## Où est quoi
- Mission : `MISSION.md` (Definition of Done à la fin). Équipe : `docs/TEAM.md`.
- Faits vérifiés dans la doc Supabase + limites du poste : **`.team/BACKEND_DOCS.md` (à lire en premier)**.
- Architecture et modèle de données validés : `docs/backend/ARCHITECTURE.md`, `docs/backend/DATA_MODEL.md`.
- Ton brief : `.team/briefs/<rôle>.md`. Tes tâches et comptes-rendus : `.team/tasks/<rôle>.md`.
- Branche d'intégration : `backend`. Ta branche : `team/<rôle>`, worktree `../tinykart-<rôle>`.

## Communication (wmux CLI)
- **Lead → agent** : tâche écrite dans `.team/tasks/<rôle>.md` (dépôt principal), puis message dans ton pane.
- **Agent → lead** : quand tu termines, bloques ou échoues :
  1. compte-rendu en bas de `C:\Users\Quentin\Downloads\kartbox\kartbox\tinykart\.team\tasks\<rôle>.md`
     (chemin absolu : dépôt principal, pas ton worktree) ;
  2. `wmux notify "[<rôle>] <STATUS> <TASK>"` ;
  3. puis enchaîne la tâche suivante de ta liste si elle ne dépend de rien d'autre, sinon attends dans ton pane.

```
STATUS: DONE | BLOCKED | FAILED
TASK: <id>
CHANGED: <fichiers>
TESTS: <ok/ko + nb>
NOTE: <1 ligne>
```

## Propriété des fichiers
| Chemin | Propriétaire |
|---|---|
| `supabase/migrations/*` (schéma, RLS, fonctions SQL, PostGIS, classements, amis), `supabase/seed.sql`, `supabase/tests/database/**`, `supabase/tests/harness/**`, `packages/db-types/**` | db |
| `supabase/functions/**`, `packages/trace-format/**`, migrations **Storage / Realtime / Cron** (fichiers `*_storage_*`, `*_realtime_*`, `*_cron_*`), `docs/delete-account/**` | api |
| `app/**` (client Supabase, `services/auth`, `services/sync`, écrans compte / synchro / stand / classements), `app/package.json` | client |
| `.github/**`, `supabase/config.toml` (sauf les sections `[functions.*]`, à `api`), `supabase/templates/**`, `docs/BACKEND_SETUP.md`, `docs/AUTH_SETUP.md`, `scripts/backend/**`, `.gitleaks.toml` | ops |
| `.team/**`, `MISSION.md`, `package.json` racine, `docs/backend/**`, `docs/privacy.md`, `docs/legal.md`, `.team/CONTRACTS.md` | lead (+ architect, doc-writer) |

Migrations : nom `AAAAMMJJHHMMSS_<sujet>.sql`, horodatage réel au moment de l'écriture, **jamais** de modification d'une migration déjà fusionnée dans `backend` (on en ajoute une nouvelle). Les deux migrations existantes (`20261130…`) sont déjà publiées en v1 : on les complète par de nouvelles migrations.

## Contrats entre agents
- Schéma = `docs/backend/DATA_MODEL.md` + types générés `packages/db-types/` (source de vérité pour `api` et `client`).
- Changer un contrat : édite-le dans ta branche, une ligne `CONTRACT:` dans `.team/DECISIONS.md`, compatible en arrière.

## Règles
- Aucune question à l'utilisateur, aucune pause : décide, une ligne datée `- AAAA-MM-JJ — [<rôle>] …` dans `.team/DECISIONS.md` (dépôt principal), continue.
- **Production intouchable** : aucun `db push`, `db reset --linked`, `functions deploy`, `secrets set` vers un projet distant. Aucun projet distant n'est lié pour l'instant.
- **Aucun secret** dans le dépôt : `supabase/functions/.env`, `.env*` restent ignorés ; clés de test locales seulement (les clés de démo publiques du CLI sont acceptables dans les tests).
- L'app doit rester utilisable sans compte et sans réseau ; aucune régression des tests existants.
- Commit souvent sur ta branche (`<rôle>: …`). Jamais de push, jamais de `--force`, jamais `main`.
- `node_modules` du worktree = jonctions vers le dépôt principal : **n'installe rien et ne supprime jamais node_modules**. Si une dépendance manque, demande-la au lead dans ton compte-rendu (BLOCKED).
- Avant `DONE` : tes tests verts + `npm run ci` à la racine (ou le subagent `test-runner`).
- Subagents : `scout`, `test-runner`, `doc-writer` (haiku), `reviewer`, `fixer` (sonnet), `architect` (opus, réservé au lead sauf bug bloqué après 2 échecs). Jamais Fable.
