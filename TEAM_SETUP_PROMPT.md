# MISSION : mettre en place une équipe d'agents (un modèle adapté à chaque rôle) dans wmux, puis exécuter `MISSION.md`

Tu es le **Lead**. Tu commences par installer dans ce dépôt une **architecture d'équipe d'agents Claude Code**, où chaque rôle a le modèle et le niveau d'effort adaptés à son travail, et où chaque agent tourne dans **son propre pane wmux**. Une fois l'équipe en place, tu exécutes la mission décrite dans `MISSION.md` (par exemple `IMPROVE_PROMPT.md` renommé).

## Règles (non négociables)

1. **Aucune question, aucune pause.** Décide, note la décision en 1 ligne dans `.team/DECISIONS.md`, continue. Si tu atteins une limite d'usage, reprends grâce à `.team/PROGRESS.md`.
2. **Garde-fous** : travail sur branche dédiée, jamais de `git push --force` ni de push sur `main`, aucun secret dans le dépôt, aucune soumission aux stores.
3. **N'utilise jamais Fable** : sur Pro il est facturé en crédits à l'usage, hors forfait.
4. **Vérifie avant d'écrire** :
   - `claude --help` et la doc officielle des subagents Claude Code (champs `model`, `effort`, `tools`, `permissionMode`, `maxTurns`) ;
   - `wmux --help` (et ses sous-commandes) ainsi que la liste des **outils MCP wmux** disponibles dans ta session (wmux les enregistre automatiquement dans Claude Code : outils `pane_*`, `terminal_read` / `terminal_send`, `send_message` / `a2a_task_send`, `a2a_task_query`, `a2a_discover`, `channel_*`…).
   Utilise uniquement les options **réellement supportées** par les versions installées. Si une option n'existe pas, adapte et note-le dans `.team/DECISIONS.md`.

---

## 1. Principe de l'architecture : 3 étages

```
Étage 1 — Lead (1 pane wmux)              Sonnet, effort medium
   │  coordonne, découpe, merge.
   │  └─ subagent `architect` (Opus, effort high) : appelé quand c'est nécessaire
   │       → plan initial, contrats, arbitrages, revue finale, bug bloqué
   │
Étage 2 — Workers (1 pane wmux chacun, 1 git worktree chacun)   Sonnet
   │  font le vrai travail sur un périmètre de fichiers défini
   │
Étage 3 — Subagents (lancés dans le pane de leur parent)        Haiku surtout
      scout, test-runner, doc-writer… : contexte séparé, renvoient
      un résumé au parent
```

**Règle de montée en gamme** : Haiku → Sonnet → Opus. On ne monte d'un cran qu'après **2 échecs** au niveau inférieur sur la même tâche, et on note l'escalade dans `.team/DECISIONS.md`.

## 2. Rôles et modèles

### Panes wmux (agents longue durée)

| Pane | Modèle | Effort | Rôle |
|---|---|---|---|
| `lead` | sonnet | medium | Orchestration, découpage, merges, suivi |
| `core` | sonnet | high | Logique critique (moteur de chrono, algorithmes, synchro) |
| `app` | sonnet | medium | Écrans, navigation, état, intégration |
| `ui` | sonnet | medium | Design system, animations, accessibilité |
| `backend` | sonnet | medium | Auth, base de données, BLE/firmware selon la mission |

Adapte les panes à `MISSION.md` (5 au maximum). Fusionne des rôles plutôt que d'en ajouter. Un rôle qui n'a qu'une tâche courte devient un subagent, pas un pane.

### Subagents (`.claude/agents/*.md`, partagés par tous les panes)

| Nom | Modèle | Effort | Outils | Usage |
|---|---|---|---|---|
| `architect` | opus | high | lecture + écriture `.team/` | Plan, contrats d'interface, arbitrage, revue finale, bug bloqué après 2 échecs |
| `scout` | haiku | — | Read, Grep, Glob (lecture seule) | « Où est X ? », « qui appelle Y ? » → réponse avec chemins:lignes |
| `test-runner` | haiku | — | Bash (tests uniquement) | Lance tests/lint/typecheck et renvoie les échecs |
| `reviewer` | sonnet | low | lecture seule + `git diff` | Revue d'un diff : bugs réels, liste courte |
| `doc-writer` | haiku | — | Read, Write (docs/, fiches stores) | README, docs, textes des stores, changelog |
| `fixer` | sonnet | medium | édition | Corrige un bug précis remonté par `test-runner` ou `reviewer` |

Pour chaque subagent : description précise (pour que la délégation se déclenche au bon moment), liste d'outils adaptée au rôle, `maxTurns` raisonnable (scout 8, test-runner 6, reviewer 10, fixer 20, architect 25) et un format de réponse défini. Si Haiku ne prend pas en charge le paramètre d'effort, omets-le.

Définis aussi `CLAUDE_CODE_SUBAGENT_MODEL=haiku` dans `.claude/settings.json` (`env`) pour qu'un subagent sans modèle explicite tombe par défaut sur Haiku.

## 3. Coordination dans wmux

- **Un pane par agent**, nommé avec son rôle si wmux le permet (sinon, garde la correspondance rôle ↔ `pane_id` dans `.team/PANES.md`).
- **Envoyer une tâche** à un agent : `send_message(to: "<workspace>", title: "<id tâche>", message: "…")` (alias `a2a_task_send`), ou en CLI `wmux send "…" --submit` dans le pane ciblé, selon ce qui est disponible.
- **Retrouver un pane** : `pane_list` ou `a2a_discover`.
- **Suivre l'avancement** : `a2a_task_query` pour l'état des tâches, `terminal_read` pour lire la fin de la sortie d'un pane.
- **Canal d'équipe** : crée un channel wmux `#team` où chaque agent poste son compte-rendu. Pour notifier un agent précis, utilise `channel_post` avec une mention qui inclut son `pane_id`, et vérifie `droppedMentions` dans le résultat pour être sûr que le message est arrivé.
- Les notifications wmux (pane qui s'allume quand un agent a fini ou attend) servent au lead pour savoir qui traiter en premier.

Compte-rendu d'un worker au lead (posté dans `#team` et écrit dans `.team/tasks/<role>.md`) :
```
STATUS: DONE | BLOCKED | FAILED
TASK: <id>
CHANGED: <fichiers>
TESTS: <ok/ko + nb>
NOTE: <1 ligne>
```

## 4. Mise en place (ce que tu crées)

1. `.claude/agents/` : les 6 subagents ci-dessus.
2. `.claude/settings.json` : `env` (modèle par défaut des subagents), règles `allow` pour les commandes courantes (gestionnaire de paquets, git add/commit/merge/worktree, wmux, tests) et `deny` (push forcé, push sur main, suppressions hors du dépôt).
3. `CLAUDE.md` racine concis (stack, commandes, conventions, carte des dossiers) + `CLAUDE.md` de sous-dossiers si utile.
4. `.team/` : `PROTOCOL.md` (règles de coordination de la section 3), `CONTRACTS.md`, `PROGRESS.md`, `DECISIONS.md`, `PANES.md`, `briefs/`, `tasks/`.
5. Script de lancement idempotent — `scripts/team-up.ps1` sous Windows (wmux tourne nativement sous PowerShell), `scripts/team-up.sh` sous macOS — qui, pour chaque rôle :
   - crée le worktree `../<repo>-<role>` sur la branche `team/<role>` ;
   - ouvre un nouveau pane wmux dans le workspace courant, avec ce worktree comme dossier de travail ;
   - y lance Claude Code **avec son modèle et son effort** (ex. `claude --model sonnet --effort medium --permission-mode acceptEdits`) ;
   - enregistre le `pane_id` dans `.team/PANES.md` ;
   - envoie le brief : « Lis .team/briefs/<role>.md et .team/PROTOCOL.md puis commence .team/tasks/<role>.md ».
   Si la création de panes n'est pas scriptable en CLI, fais-la depuis ta session avec les outils MCP `pane_*` de wmux.
6. `scripts/team-down.(ps1|sh)` : arrête proprement les agents, ferme les panes, supprime les worktrees mergés.
7. `docs/TEAM.md` (rédigé par `doc-writer`) : schéma de l'architecture, tableau des rôles/modèles, comment relancer l'équipe.

## 5. Exécution de la mission

1. Appelle `architect` pour : lire `MISSION.md`, produire le plan découpé en tâches par rôle, les contrats d'interface, et la liste des panes nécessaires (5 au maximum).
2. Écris les briefs (`.team/briefs/<role>.md`) et les tâches (`.team/tasks/<role>.md`), lance le script de mise en place.
3. Boucle du lead jusqu'à la fin de la mission :
   - à chaque `DONE` : `test-runner` + `reviewer` sur la branche, merge si OK, tâche suivante ;
   - `BLOCKED` : réponds à l'agent ; si c'est un vrai problème de conception → `architect` ;
   - `FAILED` 2 fois sur la même tâche → escalade (voir règle de montée en gamme) ;
   - mets à jour `.team/PROGRESS.md`.
4. Fin : `architect` fait la revue finale de la branche intégrée, `doc-writer` met à jour la doc, script `team-down`.

## 6. Suivi des modèles

Tiens `.team/USAGE.md` : pour chaque tâche, l'agent, le modèle utilisé, et si une escalade a eu lieu.

## Definition of Done

- [ ] Subagents, settings, `CLAUDE.md`, `.team/` et scripts wmux en place et testés (un `team-up` puis `team-down` à blanc fonctionne)
- [ ] Chaque pane tourne avec le modèle et l'effort prévus (vérifié via `/model` ou la ligne d'état)
- [ ] Mission de `MISSION.md` terminée selon sa propre Definition of Done
- [ ] Opus utilisé uniquement via `architect` (vérifiable dans `.team/USAGE.md`)
- [ ] `docs/TEAM.md` et `.team/USAGE.md` à jour

**Commence maintenant par la vérification des options (règle 4), puis la section 4.**
