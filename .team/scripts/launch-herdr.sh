#!/usr/bin/env bash
# Lance l'équipe dans herdr (une tab par agent). À exécuter DEPUIS un pane herdr
# (HERDR_ENV=1), à la racine du dépôt principal. Les worktrees ../tinykart-<rôle>
# (branches rebuild-<rôle>) doivent exister (voir PROGRESS.md).
set -euo pipefail
test "${HERDR_ENV:-}" = 1 || { echo "Pas dans herdr : lance d'abord 'herdr'"; exit 1; }
WS="${HERDR_WORKSPACE_ID}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
for a in ${ROLES:-design timing hardware app qa release}; do
  wt="$(dirname "$ROOT")/tinykart-$a"
  pane=$(herdr tab create --workspace "$WS" --cwd "$wt" --label "$a" --no-focus | node -pe 'JSON.parse(require("fs").readFileSync(0)).result.root_pane.pane_id')
  herdr agent start "$a" --kind claude --pane "$pane"
  herdr agent prompt "$a" "$(cat "$ROOT/.team/briefs/_common.md" "$ROOT/.team/briefs/$a.md")"
done
herdr agent list
