#!/usr/bin/env bash
# Usage : run-logged.sh <étiquette> <commande...>
# Exécute la commande, garde sa sortie dans $RUNNER_TEMP/<étiquette>.log et, en cas d'échec,
# republie les dernières lignes en annotations ::error:: (lisibles sans compte GitHub).
label="$1"; shift
log="${RUNNER_TEMP:-/tmp}/${label}.log"
"$@" 2>&1 | tee "$log"
code=${PIPESTATUS[0]}
if [ "$code" -ne 0 ]; then
  echo "::error title=$label échoué (exit $code)::commande : $*"
  # lignes pertinentes d'abord (erreurs), sinon la fin du journal
  { grep -iE 'error|fatal|fail|panic|exception|SQLSTATE|duplicate|already exists|does not exist|unhealthy|invalid|missing' "$log" | tail -30; } >"$log.rel" || true
  [ -s "$log.rel" ] || tail -30 "$log" >"$log.rel"
  while IFS= read -r line; do
    line="${line//$'\r'/}"; line="${line//%/%25}"
    printf '::error title=%s::%s\n' "$label" "${line:0:400}"
  done <"$log.rel"
  echo "::group::fin du journal $label"; tail -60 "$log"; echo "::endgroup::"
  exit "$code"
fi
