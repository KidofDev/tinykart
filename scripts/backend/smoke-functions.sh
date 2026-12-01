#!/usr/bin/env bash
# Smoke test des Edge Functions en local : sert les fonctions et vérifie qu'elles répondent
# (jamais d'erreur 5xx, JWT absent => 401 pour les fonctions protégées).
# Prérequis : `supabase start` déjà lancé. Aucun secret réel n'est utilisé.
set -euo pipefail

FUNCS_DIR="supabase/functions"
names=()
if [ -d "$FUNCS_DIR" ]; then
  for d in "$FUNCS_DIR"/*/; do
    n="$(basename "$d")"
    # dossiers partagés (_shared) et sans index : ignorés
    case "$n" in _*) continue ;; esac
    [ -f "$d/index.ts" ] && names+=("$n")
  done
fi
if [ "${#names[@]}" -eq 0 ]; then
  echo "::notice::Aucune Edge Function à tester pour l'instant."
  exit 0
fi

API_URL="$(supabase status -o env | grep '^API_URL=' | cut -d= -f2- | tr -d '"')"
log="$(mktemp)"
supabase functions serve >"$log" 2>&1 &
serve_pid=$!
# journal affiché sous `::stop-commands::` : il ne peut pas injecter de commande de workflow
stop_token="stop-$RANDOM$RANDOM$RANDOM"
trap 'kill "$serve_pid" 2>/dev/null || true; echo "::stop-commands::$stop_token"; cat "$log" || true; echo "::$stop_token::"' EXIT

# attend que le runtime réponde (60 s max)
for _ in $(seq 1 30); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "$API_URL/functions/v1/${names[0]}" || true)"
  [ "$code" != "000" ] && [ "$code" != "502" ] && [ "$code" != "503" ] && break
  sleep 2
done

fail=0
for n in "${names[@]}"; do
  # premier appel = démarrage à froid du worker : 502/503/000 transitoires, on réessaie (≈ 60 s)
  for _ in $(seq 1 12); do
    code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API_URL/functions/v1/$n" || true)"
    case "$code" in 502|503|000) sleep 5 ;; *) break ;; esac
  done
  echo "$n -> HTTP $code"
  case "$code" in
    5*|000) echo "::error::La fonction $n répond $code"; fail=1
      tail -20 "$log" | while IFS= read -r l; do l="${l//$'\r'/}"; l="${l:0:400}"; echo "::error title=functions serve::${l//%/%25}"; done ;;
  esac
done
exit "$fail"
