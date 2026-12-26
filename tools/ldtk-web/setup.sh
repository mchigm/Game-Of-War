#!/usr/bin/env bash
# Fetch the LDtk upstream source (forked, MIT) into ./upstream and install the
# Haxe deps it needs. The upstream is NOT committed into this repo (254 MB, and a
# live fork); it is cloned on demand. Idempotent: re-running skips work already
# done (existing clone / installed deps). Run from tools/ldtk-web/.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
UPSTREAM="$ROOT/upstream"
export HAXE_STD_PATH="${HAXE_STD_PATH:-/opt/homebrew/lib/haxe/std}"
export PATH="/opt/homebrew/bin:$PATH"

# 1. Haxe toolchain (macOS / Homebrew).
if ! command -v haxe >/dev/null 2>&1; then
  echo "Installing Haxe..." >&2
  brew install haxe
fi

# 2. Vendored upstream source (shallow; not committed).
if [ -d "$UPSTREAM/.git" ] && [ -f "$UPSTREAM/renderer.hxml" ]; then
  echo "Upstream already cloned at $UPSTREAM — skipping clone." >&2
elif [ -d "$UPSTREAM" ]; then
  # A partial/non-git directory (e.g. a failed earlier clone): remove it so the
  # clone starts clean rather than erroring on a half-created tree.
  echo "Removing incomplete upstream checkout at $UPSTREAM..." >&2
  rm -rf "$UPSTREAM"
  echo "Cloning deepnight/ldtk (shallow) into $UPSTREAM..." >&2
  git clone --depth 1 https://github.com/deepnight/ldtk.git "$UPSTREAM"
else
  echo "Cloning deepnight/ldtk (shallow) into $UPSTREAM..." >&2
  git clone --depth 1 https://github.com/deepnight/ldtk.git "$UPSTREAM"
fi

# 3. Haxe libraries (git-pinned, per upstream setup.hxml). Installing is
#    idempotent (haxelib no-ops on already-installed libs), so re-run cheaply.
echo "Ensuring Haxe libraries are installed (haxe setup.hxml)..." >&2
( cd "$UPSTREAM" && haxe setup.hxml )

echo "Done. Next: haxe web.hxml  (then serve tools/ldtk-web/web/ on port 6176)" >&2
