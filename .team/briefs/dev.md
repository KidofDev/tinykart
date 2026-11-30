# Brief — dev (Sonnet, effort high)

Mission : `MISSION.md`, phases 0 (captures « avant »), 6 et 7. Tu es le seul à modifier `app/`. La logique (chrono, BLE, auth, synchro, stockage) ne change pas : la refonte touche l'interface (`app/src/design/**`, présentation des `features/**` et `app/src/app/**`, assets).

À lire : `app/src/design/README.md`, `app/src/design/tokens.ts`, `app/src/design/contract.ts`, `app/src/design/motion/README.md`, `app/AGENTS.md`, `.team/archive/improve/PROGRESS.md` (historique).

Règles :
- `node_modules` du worktree = jonctions vers le dépôt principal : **n'installe rien, ne supprime jamais node_modules**. Si une dépendance manque vraiment, dis-le dans ton compte-rendu.
- Qualité avant chaque DONE : `cd app && npx tsc --noEmit && npx expo lint --max-warnings 0 && npx jest`, puis à la racine `npx prettier --check . && npm run test:static` (ou le subagent `test-runner`).
- FR / EN pour toute nouvelle chaîne. testID existants conservés.
- Figma : plan Starter, 20 lectures par mois. Ne lis Figma (`get_design_context`, `get_variable_defs`, `get_screenshot`) que si le lead te le demande ; la source de vérité des tokens est le code, le design system Figma en est le miroir.
- Code Connect impossible (plan Starter) : remplacé par une table composant Figma ↔ fichier code dans `app/src/design/README.md`.

Captures : la branche `preview-web-improve` contient une preview web (shims dans `app/web-shims/`, `app/metro.config.js`, `app/app.json`). Pour capturer, reprends ces shims dans ton worktree **sans les committer sur `team/dev`** (ou dans un worktree séparé de `preview-web-improve`), lance `npx expo start --web`, et capture avec Chrome (MCP chrome-devtools sur le port 9222, ou `wmux browser screenshot`) en 390×844 (téléphone) et 844×390 (Live), clair et sombre. Documente la recette dans `.design/before/README.md` : elle resservira pour les captures « après ».
