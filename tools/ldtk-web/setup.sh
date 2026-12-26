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
  echo "Upstream already cloned at $UPSTREAM - skipping clone." >&2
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

# 4. Patch deepnightLibs' Electron wrappers so a non-Electron (`-D web`) build is
#    allowed. deepnightLibs ships `#if !electron #error` in three dn.js.Electron*
#    classes; our browser shims provide the `electron.*` types they reference, so
#    we relax the guard to also accept `-D web`. Idempotent.
echo "Patching deepnightLibs for the web build..." >&2
dllibs_dir="$(haxelib path deepnightLibs 2>/dev/null | head -1 || true)"
if [ -n "$dllibs_dir" ]; then
  for f in ElectronTools ElectronDialogs ElectronUpdater; do
    p="$dllibs_dir/src/dn/js/$f.hx"
    if [ -f "$p" ]; then
      perl -i -pe 's/^#if !electron$/#if (!electron \&\& !web)/' "$p"
      echo "  patched $p" >&2
    fi
  done
else
  echo "  WARNING: deepnightLibs not found - run haxe setup.hxml first." >&2
fi

# 5. Copy static web assets from upstream (jQuery, CSS, page templates, images).
#    The renderer loads these at runtime (jQuery + templates via readFileSync).
echo "Copying web assets (jquery/css/tpl/img/...)..." >&2
mkdir -p "$ROOT/web/assets"
cp -R "$UPSTREAM/app/assets/." "$ROOT/web/assets/" 2>/dev/null || true

# 6. Copy a spike demo project (auto-loaded via the getRawArgs shim) so a level
#    can render without a file dialog. Replace with a real open-flow later.
echo "Copying spike demo project..." >&2
cp "$UPSTREAM/app/extraFiles/samples/AutoLayers_1_basic.ldtk" "$ROOT/web/sample.ldtk" 2>/dev/null || true
cp -R "$UPSTREAM/app/extraFiles/samples/atlas" "$ROOT/web/atlas" 2>/dev/null || true

# 7. Patch the `format` haxelib so PNG encoding works on JS (zlib via pako).
fmt_dir="$(haxelib path format 2>/dev/null | head -1 || true)"
if [ -n "$fmt_dir" ]; then
  python3 "$ROOT/patch-formatlib.py" "$fmt_dir" >&2 || true
fi

# 8. Patch upstream source for the web build (isInAppDir + editor expose).
python3 "$ROOT/patch-upstream.py" "$UPSTREAM" >&2 || true

echo "Done. Next: ( cd upstream && haxe ../web.hxml )  then serve tools/ldtk-web/web/ on port 6176" >&2
