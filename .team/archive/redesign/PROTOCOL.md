# Protocole d'équipe (mission « redesign »)

## Où est quoi
- Mission : `MISSION.md` (Definition of Done à la fin). Architecture d'équipe : `docs/TEAM.md`.
- Ton brief : `.team/briefs/<rôle>.md`. Ta liste de tâches et tes comptes-rendus : `.team/tasks/<rôle>.md`.
- Branche d'intégration : `redesign`. Ta branche : `team/<rôle>`, dans ton worktree `../tinykart-<rôle>`.

## Communication (wmux CLI, pas de serveur MCP wmux dans ces sessions)
- **Lead → agent** : le lead écrit la tâche dans `.team/tasks/<rôle>.md` (dépôt principal) puis
  `wmux send --surface <surfaceId> "…"` + `wmux send-key --surface <surfaceId> enter`.
- **Agent → lead** : quand tu termines, bloques ou échoues :
  1. ajoute ton compte-rendu en bas de `C:\Users\Quentin\Downloads\kartbox\kartbox\tinykart\.team\tasks\<rôle>.md`
     (chemin absolu : le dépôt principal, pas ton worktree) ;
  2. `wmux notify "[<rôle>] <STATUS> <TASK>"` ;
  3. puis attends (ne termine pas ta session) : le lead te répondra dans ton pane.
- Canal `#team` : wmux 2.60 n'a pas de canaux en CLI ; le fil d'équipe est `.team/tasks/*.md`
  (un fichier par agent, comptes-rendus empilés).

Format du compte-rendu :
```
STATUS: DONE | BLOCKED | FAILED
TASK: <id>
CHANGED: <fichiers>
TESTS: <ok/ko + nb>
NOTE: <1 ligne>
```

## Règles
- Aucune question à l'utilisateur, aucune pause : décide, une ligne datée `[<rôle>] …` dans
  `.team/DECISIONS.md` (dépôt principal), continue.
- Commit souvent sur ta branche (`<rôle>: …`). Jamais de push, jamais de `--force`, jamais `main`.
- Ne modifie pas la logique (chrono, BLE, auth, synchro) : la refonte touche l'interface.
- Avant `DONE` côté code : `test-runner` (subagent) vert.
- Subagents disponibles : `scout`, `test-runner`, `doc-writer` (haiku), `reviewer`, `fixer` (sonnet),
  `architect` (opus — réservé au lead, sauf bug bloqué après 2 échecs).
- Montée en gamme : Haiku → Sonnet → Opus seulement après 2 échecs sur la même tâche ; noter l'escalade.
- Jamais Fable.

## Figma (plan Starter : 20 appels de LECTURE par mois pour tout le compte)
- Écritures exemptes : `use_figma`, `create_new_file`, `generate_figma_design`, `whoami`.
- Lectures comptées : `get_screenshot`, `get_design_context`, `get_variable_defs`, `get_metadata`,
  `search_design_system`, `get_libraries`… Chaque lecture se note dans `.design/FIGMA.md` (budget).
  Préfère lire ce qu'un `use_figma` renvoie (il peut retourner des infos du fichier) plutôt qu'un outil de lecture.
- Charge le skill indiqué par le serveur Figma avant l'outil (`figma-use` avant `use_figma`, etc.).
- Un seul agent écrit à la fois sur une page : `system` possède « Design system » et « Guide »,
  `screens` possède les pages d'écrans.
- Code Connect : indisponible (plans Organization/Enterprise seulement).
