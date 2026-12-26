#!/usr/bin/env bash
# Fetch the LDtk upstream source (forked, MIT) into ./upstream and install the
# Haxe deps it needs. The upstream is NOT committed into this repo (254 MB, and a
# live fork); it is cloned on demand. Run from tools/ldtk-web/.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
export HAXE_STD_PATH="${HAXE_STD_PATH:-/opt/homebrew/lib/haxe/std}"
export PATH="/opt/homebrew/bin:$PATH"

# 1. Haxe toolchain (macOS / Homebrew).
if ! command -v haxe >/dev/null 2>&1; then
  echo "Installing Haxe…" >&2
  brew install haxe
fi

# 2. Vendored upstream source (shallow; not committed).
if [ ! -f "$ROOT/upstream/renderer.hxml" ]; then
  echo "Cloning deepnight/ldtk (shallow) into upstream/…" >&2
  git clone --depth 1 https://github.com/deepnight/ldtk.git "$ROOT/upstream"
fi

# 3. Haxe libraries (git-pinned, per upstream setup.hxml).
echo "Installing Haxe libraries (haxe setup.hxml)…" >&2
( cd "$ROOT/upstream" && haxe setup.hxml )

echo "Done. Next: haxe web.hxml  (then serve tools/ldtk-web/web/ on port 6176)" >&2
