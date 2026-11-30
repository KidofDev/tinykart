# MISSION : reprendre le projet et l'équipe d'agents dans wmux après une interruption

Tu es le **Lead**. La session précédente s'est arrêtée (reset, limite d'usage, plantage, redémarrage du PC). Ta mission : **retrouver exactement où en était l'équipe, remettre chaque agent en route dans son pane wmux, et terminer la mission** décrite dans `MISSION.md`, en suivant l'architecture décrite dans `TEAM_SETUP_PROMPT.md` (ou `docs/TEAM.md`).

## Règles (non négociables)

1. **Aucune question, aucune pause.** Décide, note la décision en 1 ligne dans `.team/DECISIONS.md`, continue jusqu'à la Definition of Done de `MISSION.md`.
2. **Ne perds aucun travail.** Avant de relancer, réinitialiser ou supprimer quoi que ce soit (pane, worktree, branche), vérifie qu'il n'y a pas de modifications non commitées. S'il y en a, commit-les sur la branche de l'agent avec le message `wip: sauvegarde avant reprise`.
3. **Ne refais pas ce qui est fait.** Une tâche marquée DONE et mergée ne se relance pas.
4. **Garde-fous** : jamais de `git push --force`, jamais de push sur `main`, aucun secret dans le dépôt, aucune soumission aux stores, jamais de Fable.
5. **Ne relance pas un agent encore vivant** : un agent qui travaille déjà dans son pane reçoit au plus un court message, pas un nouveau démarrage.

---

## Étape 0 — Rendre la reprise permanente (à faire en premier, une seule fois, idempotent)

Avant tout le reste, installe ce qu'il faut pour que les prochaines reprises se fassent sans recoller ce prompt. Si un élément existe déjà, mets-le à jour au lieu de le dupliquer.

1. **Skill de reprise global** : crée `~/.claude/skills/team-resume/SKILL.md` (sous Windows : `%USERPROFILE%\.claude\skills\team-resume\SKILL.md`). Frontmatter :
   ```yaml
   ---
   name: team-resume
   description: Reprend le projet et l'équipe d'agents dans wmux après un reset, une limite d'usage ou un plantage. À utiliser quand l'utilisateur tape /team-resume ou demande de reprendre le projet.
   ---
   ```
   Corps : **l'intégralité de ce prompt**, à partir de « # MISSION ». Ne l'appelle pas `resume` : ce nom est déjà pris par la commande intégrée `/resume` de Claude Code.
2. **Skill de mise en place global** : si `TEAM_SETUP_PROMPT.md` existe dans le dépôt, crée de la même façon `~/.claude/skills/team-up/SKILL.md` avec son contenu (`name: team-up`, description : met en place l'équipe d'agents dans wmux pour un projet).
3. **Hook `SessionStart`** dans `.claude/settings.json` du projet : **fusionne** avec l'existant, ne remplace aucun hook déjà présent (ceux de claude-mem notamment). Il affiche au démarrage de chaque session l'état de l'équipe :
   ```json
   {
     "hooks": {
       "SessionStart": [
         {
           "hooks": [
             {
               "type": "command",
               "command": "cat .team/PROGRESS.md .team/PANES.md 2>/dev/null; tail -n 15 .team/DECISIONS.md 2>/dev/null; true"
             }
           ]
         }
       ]
     }
   }
   ```
   Vérifie quel shell Claude Code utilise sur cette machine (Git Bash en général sous Windows). Si `cat`/`tail` ne sont pas disponibles, utilise l'équivalent PowerShell (`Get-Content`). Le hook ne doit jamais faire échouer le démarrage, même si `.team/` n'existe pas.
4. **`CLAUDE.md` du projet** : ajoute (si absente) la ligne : « Au démarrage, si `.team/PROGRESS.md` montre une mission non terminée, applique le skill `team-resume` sans rien demander. »
5. **Vérifie** : le JSON de `settings.json` est valide, les deux `SKILL.md` ont un frontmatter correct, et le skill apparaît bien dans la liste des skills de Claude Code (consulte la doc ou l'aide du CLI pour savoir comment les lister). Commit les fichiers du projet (`.claude/settings.json`, `CLAUDE.md`) sur la branche d'intégration. Note ce qui a été installé dans `.team/DECISIONS.md`.

## Étape 1 — Lire l'état sauvegardé

Lis, dans cet ordre :
- `MISSION.md` et sa Definition of Done ;
- `.team/PROGRESS.md` (où en est chaque tâche) ;
- les 20 dernières lignes de `.team/DECISIONS.md` ;
- `.team/PANES.md` (correspondance rôle ↔ pane_id) ;
- `.team/tasks/*.md` (tâche courante et derniers comptes-rendus de chaque agent) ;
- `.team/USAGE.md` si présent.

Si **claude-mem** est installé, utilise aussi ses outils de recherche pour retrouver le contexte des tâches en cours (décisions, bugs déjà rencontrés, pistes abandonnées). En cas de contradiction avec `.team/`, c'est `.team/` qui fait foi.

Puis l'état git :
- `git status`, `git branch -a`, `git worktree list` ;
- pour chaque branche `team/<role>` : derniers commits (`git log --oneline -5`) et si elle est déjà mergée dans la branche d'intégration ;
- modifications non commitées dans chaque worktree.

**Si `.team/` n'existe pas ou est vide** : reconstruis l'état depuis l'historique git et le code, écris un nouveau `.team/PROGRESS.md`, puis applique `TEAM_SETUP_PROMPT.md` pour remettre l'équipe en place avant de continuer.

## Étape 2 — Faire l'état des lieux dans wmux

Avec les outils MCP de wmux (vérifie d'abord ceux disponibles dans ta session) ou la CLI (`wmux --help`) :
- `pane_list` / `a2a_discover` : quels panes existent encore ;
- compare avec `.team/PANES.md` ;
- pour chaque pane existant : `terminal_read` sur les dernières lignes pour savoir si l'agent travaille, attend une réponse, a fini, ou si Claude Code est fermé ;
- `a2a_task_query` pour l'état des tâches envoyées ;
- lis les messages non lus du canal `#team` (`channel_unread` puis `channel_read`).

Classe chaque rôle dans une de ces catégories et écris le résultat dans `.team/RESUME.md` :

| État | Ce que tu fais |
|---|---|
| **Actif** (travaille encore) | Ne touche à rien, continue à le suivre |
| **En attente** (pose une question ou attend une validation) | Réponds-lui directement |
| **Fini non traité** (compte-rendu DONE non mergé) | `test-runner` + `reviewer` puis merge |
| **Pane vivant, Claude fermé** | Relance Claude Code dans ce pane avec son modèle et son effort |
| **Pane disparu** | Recrée le pane, relance l'agent |
| **Plus utile** (toutes ses tâches sont faites) | Ferme son pane et supprime son worktree mergé |

## Étape 3 — Réparer et relancer

- Relance les agents manquants avec `scripts/team-up.ps1` (ou `.sh`), qui est idempotent : il ne doit recréer que ce qui manque. Chaque agent garde **son modèle et son effort** prévus (vérifie dans `.team/PANES.md` ou `docs/TEAM.md`).
- Si le script ne gère pas un cas, fais-le à la main avec les outils `pane_*` de wmux, puis corrige le script pour la prochaine fois.
- Mets à jour `.team/PANES.md` avec les nouveaux `pane_id`.
- Vérifie que les worktrees existent toujours et sont sur la bonne branche ; recrée ceux qui manquent depuis leur branche `team/<role>`.
- Vérifie que les subagents (`.claude/agents/`) et `.claude/settings.json` sont toujours là ; recrée-les depuis `TEAM_SETUP_PROMPT.md` s'ils manquent.

## Étape 4 — Remettre chaque agent dans le contexte

À chaque agent relancé, envoie (`send_message` / `a2a_task_send`, ou `wmux send "…" --submit`) un message court :

> Reprise après interruption. Lis `.team/briefs/<role>.md`, `.team/PROTOCOL.md` et `.team/tasks/<role>.md`, puis regarde `git log --oneline -10` et `git status` sur ta branche pour voir où tu t'étais arrêté. Termine la tâche en cours, sans refaire ce qui est déjà commité, puis poste ton compte-rendu dans #team.

Si une tâche en cours était trop avancée dans un sens qui pose problème, ou si son agent a échoué deux fois, fais appel au subagent `architect` pour décider : reprendre, découper autrement ou réattribuer.

## Étape 5 — Noter la reprise

Ajoute en haut de `.team/PROGRESS.md` :
```
## Reprise <date heure>
- Trouvé : <résumé de l'état en 2-3 lignes>
- Relancé : <rôles>
- Mergé : <branches>
- Reste : <tâches restantes>
```

## Étape 6 — Continuer la mission

Reprends la boucle normale du lead (section 5 de `TEAM_SETUP_PROMPT.md`) :
- à chaque `DONE` : `test-runner` + `reviewer`, merge si OK, tâche suivante ;
- `BLOCKED` : réponds ; vrai problème de conception → `architect` ;
- `FAILED` 2 fois → escalade de modèle ;
- tiens `.team/PROGRESS.md` à jour après chaque tâche, pour qu'une prochaine reprise soit immédiate.

Quand la Definition of Done de `MISSION.md` est entièrement cochée : revue finale par `architect`, doc mise à jour par `doc-writer`, script `team-down`, puis rapport final dans `.team/FINAL_REPORT.md`.

**Commence maintenant par l'étape 1.**
