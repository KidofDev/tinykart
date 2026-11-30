# Équipe d'agents (refonte graphique « redesign »)

Ce document décrit l'équipe d'agents Claude Code utilisée pour la refonte.
Règles de coordination détaillées : `.team/PROTOCOL.md`.

## 1. Les 3 étages

```
Étage 1 : LEAD (session principale)
   │  découpe, lance les workers, merge, suit l'avancement
   │
   ├── architect (subagent Opus) : plan, contrats, arbitrages, revue finale
   │
Étage 2 : WORKERS (un pane wmux chacun, un worktree git chacun)
   │  research   system   screens   dev
   │  branche team/<rôle>, dossier ../tinykart-<rôle>
   │
Étage 3 : SUBAGENTS (lancés dans le pane de leur parent, contexte séparé)
      scout, test-runner, doc-writer (Haiku)
      reviewer, fixer (Sonnet)
```

Les subagents sont définis dans `.claude/agents/*.md`. Ils renvoient un résumé court à leur parent.

## 2. Rôles, modèles et effort

Panes wmux (agents longue durée) :

| Rôle | Modèle | Effort | Mission |
|---|---|---|---|
| lead | Opus (fixé au lancement de la session) | — | Orchestration, découpage, merges |
| research | Sonnet | medium | Références visuelles (Muzli, pages publiques) |
| system | Sonnet | medium | Design system et guide (Figma) |
| screens | Sonnet | medium | Pages d'écrans (Figma) |
| dev | Sonnet | high | Intégration dans le code de l'app |

Subagents (partagés par tous les panes) :

| Nom | Modèle | Effort | Usage | Tours max |
|---|---|---|---|---|
| architect | Opus | high | Plan, contrats, arbitrage, revue finale, bug bloqué | 25 |
| scout | Haiku | — | « Où est X ? » (lecture seule) | 8 |
| test-runner | Haiku | — | Tests, lint, typecheck : renvoie les échecs | 6 |
| doc-writer | Haiku | — | Docs, `.md`, `docs/`, `.design/` | 12 |
| reviewer | Sonnet | low | Revue d'un diff : bugs réels seulement | 10 |
| fixer | Sonnet | medium | Correctif ciblé d'un bug précis | 20 |

Règle de montée en gamme : Haiku → Sonnet → Opus, seulement après 2 échecs sur la même tâche. L'escalade est notée dans `.team/DECISIONS.md`.

## 3. Communiquer

- **Lead vers un agent** : le lead écrit la tâche dans `.team/tasks/<rôle>.md`, puis
  `wmux send --surface <surfaceId> "…"` suivi de `wmux send-key --surface <surfaceId> enter`.
- **Agent vers le lead** : il ajoute son compte-rendu en bas de `.team/tasks/<rôle>.md` (dépôt principal, pas le worktree), puis lance `wmux notify "[<rôle>] <STATUS> <TASK>"`.
- Format du compte-rendu :
  ```
  STATUS: DONE | BLOCKED | FAILED
  TASK: <id>
  CHANGED: <fichiers>
  TESTS: <ok/ko + nb>
  NOTE: <1 ligne>
  ```
- Décisions : une ligne datée `[<rôle>] …` dans `.team/DECISIONS.md`.
- Correspondance rôle, pane et surface : `.team/PANES.md` (mis à jour par le script).

## 4. Lancer l'équipe

Depuis la racine du dépôt :

```
powershell -File scripts/team-up.ps1                    # les 4 workers
powershell -File scripts/team-up.ps1 -Roles research,dev
powershell -File scripts/team-up.ps1 -DryRun            # affiche sans rien lancer
```

Pour chaque rôle, le script :
1. crée le worktree `../tinykart-<rôle>` sur `team/<rôle>`, depuis `redesign`, avec `node_modules` relié par jonctions ;
2. ouvre un pane wmux et y lance Claude Code avec son modèle et son effort ;
3. envoie le brief (« lis `.team/briefs/<rôle>.md` et `.team/PROTOCOL.md` ») ;
4. met à jour `.team/PANES.md`.

Le script est idempotent : un rôle dont l'agent tourne déjà n'est pas relancé.
Les workers tournent en `bypassPermissions`. Les règles `deny` de `.claude/settings.json` restent la barrière : pas de push forcé, pas de push sur `main`, pas de soumission aux stores.

## 5. Arrêter l'équipe

```
powershell -File scripts/team-down.ps1                  # tous les rôles
powershell -File scripts/team-down.ps1 -Roles dev -DryRun
```

Le script arrête les agents, ferme leurs panes et supprime un worktree seulement si :
- il n'a aucune modification non commitée ;
- la branche `team/<rôle>` est déjà mergée dans `redesign`.

Sinon, il avertit et conserve le worktree.

## 6. Reprendre après une interruption

Une limite d'usage ou une fermeture de session ne fait rien perdre : l'état vit dans `.team/` (tâches, décisions, panes, progression).

- Lancer `/team-resume` (skill global) : il relit `.team/` et reprend là où l'équipe s'est arrêtée. La consigne est dans `.team/RESUME_PROMPT.md`.
- Un hook `SessionStart` dans `.claude/settings.json` rappelle l'état au démarrage d'une session.
- Relancer ensuite `team-up.ps1` pour les rôles arrêtés : les rôles déjà actifs sont ignorés.

## 7. Limites connues

- **Figma, plan Starter** : 20 appels de lecture par mois pour tout le compte. Les écritures sont libres. Chaque lecture est notée dans `.design/FIGMA.md`. Code Connect est indisponible.
- **Mobbin** : payant, non utilisé.
- **Muzli, plan gratuit** : une séance de design de 2 h par semaine. Toutes les recherches sont groupées dans une seule séance, menée par `research`.
- **Pas de serveur MCP wmux** dans ces sessions : la coordination passe par la CLI wmux.
- **Pas de canal `#team`** en CLI (wmux 2.60) : `.team/tasks/` sert de fil d'équipe.
- **Lead en Opus** : fixé au lancement de la session, impossible à changer depuis l'intérieur. Opus n'est donc pas réservé à `architect` pour le lead.
- **PowerShell 5.1** casse les guillemets imbriqués vers un exécutable natif : Claude est lancé sans prompt, puis le brief est envoyé avec `wmux send`.
- **Fable** : jamais utilisé (facturé à l'usage hors forfait).
