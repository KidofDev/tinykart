#!/usr/bin/env sh
# Tests PC du firmware KartBox (parseur UBX, trames BLE v1). Aucun matériel requis.
# Usage : sh firmware/test/run.sh   (g++ ou clang++ ; variable CXX pour forcer)
set -eu
DIR=$(cd "$(dirname "$0")" && pwd)
CXX=${CXX:-}
if [ -z "$CXX" ]; then
  for c in g++ clang++ c++; do
    if command -v "$c" >/dev/null 2>&1; then CXX=$c; break; fi
  done
fi
if [ -z "$CXX" ]; then
  echo "Aucun compilateur C++ trouvé (g++/clang++). Installe MSYS2/MinGW, ou lance ce script sous Linux/WSL/CI." >&2
  exit 2
fi
OUT=${TMPDIR:-/tmp}/kartbox_test_ubx$$
"$CXX" -std=c++17 -O1 -Wall -Wextra -Werror -o "$OUT" "$DIR/test_ubx.cpp"
"$OUT"
rc=$?
rm -f "$OUT" "$OUT.exe"
exit $rc
