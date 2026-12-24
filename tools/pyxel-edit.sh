#!/usr/bin/env bash
# Open the Pyxel pixel-art/chiptune editor on the repo's resource file.
#
# Usage:  ./tools/pyxel-edit.sh        (or: pnpm pyxel:edit)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PYXRES="$ROOT/assets-src/pyxel/netinfantry.pyxres"

if [ ! -f "$PYXRES" ]; then
  echo "Error: resource file not found: $PYXRES" >&2
  echo "Run: pnpm assets  (to generate it)" >&2
  exit 1
fi

# Prefer the env's pyxel binary directly, then fall back to `conda run`.
PYXEL=""
for candidate in \
  "/opt/anaconda3/envs/netinfantry-pyxel/bin/pyxel" \
  "/usr/local/anaconda3/envs/netinfantry-pyxel/bin/pyxel" \
  "/opt/homebrew/anaconda3/envs/netinfantry-pyxel/bin/pyxel"; do
  if [ -x "$candidate" ]; then
    PYXEL="$candidate"
    break
  fi
done

if [ -n "$PYXEL" ]; then
  exec "$PYXEL" edit "$PYXRES"
elif command -v conda >/dev/null 2>&1; then
  exec conda run -n netinfantry-pyxel pyxel edit "$PYXRES"
else
  echo "Error: Pyxel environment 'netinfantry-pyxel' not found." >&2
  echo "Create it with:" >&2
  echo "  conda create -n netinfantry-pyxel python=3.12" >&2
  echo "  conda run -n netinfantry-pyxel pip install pyxel" >&2
  exit 1
fi
