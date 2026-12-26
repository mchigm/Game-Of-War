#!/usr/bin/env bash
# Open a map editor in the browser.
#
# Usage:  bash tools/map-edit.sh         (or: pnpm map:edit-page)
#
# Preferred target is the LDtk web fork ("GameTools", tools/ldtk-web/) on its
# reserved port 6176. The fork is still in spike (no working web build yet), so
# until `renderer.js` exists this script falls back to the shipped `.gowmap`
# browser editor (http://127.0.0.1:5173/map-editor.html), which is fully usable
# and already imports `.ldtk`.
#
# Flow:
#   1. reuse a running fork server on 6176 (open it),
#   2. else build the fork (clone upstream + `haxe web.hxml`) if missing,
#   3. if that build succeeds, serve + open the fork on 6176,
#   4. otherwise fall back to the `.gowmap` editor on the Vite dev server.
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WEB_DIR="$ROOT/tools/ldtk-web"
PORT="${LDtk_PORT:-6176}"
LOG="${TMPDIR:-/tmp}/netinfantry-map-edit.log"

open_url() {
  case "$(uname -s)" in
    Darwin) open "$1" ;;
    Linux) if command -v xdg-open >/dev/null 2>&1; then xdg-open "$1"; else echo "Open: $1"; fi ;;
    *) echo "Open: $1" ;;
  esac
}

# 1. Reuse an already-running fork server on the reserved port.
if curl -fsS -o /dev/null "http://127.0.0.1:$PORT/" 2>/dev/null; then
  open_url "http://127.0.0.1:$PORT/"
  echo "Opened LDtk web fork at http://127.0.0.1:$PORT/"
  exit 0
fi

# 2. Build the fork if it isn't built yet (setup.sh is idempotent).
built=0
if [ -f "$WEB_DIR/web/renderer.js" ]; then
  built=1
else
  if [ ! -f "$WEB_DIR/upstream/renderer.hxml" ]; then
    echo "Setting up the LDtk web fork (clone upstream + install Haxe deps)..." >&2
    bash "$WEB_DIR/setup.sh"
  fi
  echo "Compiling the LDtk renderer (haxe web.hxml)..." >&2
  # web.hxml must run from the upstream dir (macros read app/ + docs/ relative to CWD).
  if ( cd "$WEB_DIR/upstream" && haxe ../web.hxml ) >"$LOG" 2>&1; then
    built=1
  else
    echo "LDtk web fork isn't buildable yet (see tools/ldtk-web/SPIKE.md)." >&2
    echo "Falling back to the .gowmap editor. Compile tail:" >&2
    tail -n 8 "$LOG" >&2 || true
  fi
fi

# 3. Fork built -> serve + open it on 6176.
if [ "$built" = 1 ]; then
  echo "Starting the LDtk web fork server on 127.0.0.1:$PORT..." >&2
  for attempt in 1 2; do
    ( cd "$WEB_DIR/web" && nohup python3 -m http.server "$PORT" >"$LOG" 2>&1 ) &
    i=0
    while [ "$i" -lt 40 ]; do
      sleep 0.5
      if curl -fsS -o /dev/null "http://127.0.0.1:$PORT/" 2>/dev/null; then
        open_url "http://127.0.0.1:$PORT/"
        echo "Opened LDtk web fork at http://127.0.0.1:$PORT/ (server left running)"
        exit 0
      fi
      i=$((i + 1))
    done
    echo "  attempt $attempt failed - fork server did not come up." >&2
  done
  echo "Failed to start the LDtk web fork server (log: $LOG)." >&2
  exit 1
fi

# 4. Fallback: the shipped .gowmap editor on the Vite dev server.
echo "Opening the .gowmap map editor (fallback)." >&2
for p in 5173 5174 5175; do
  if curl -fsS -o /dev/null "http://127.0.0.1:$p/map-editor.html" 2>/dev/null; then
    open_url "http://127.0.0.1:$p/map-editor.html"
    echo "Opened .gowmap editor at http://127.0.0.1:$p/map-editor.html"
    exit 0
  fi
done

echo "Starting dev server (pnpm dev)..." >&2
for attempt in 1 2; do
  ( cd "$ROOT" && nohup pnpm dev >"$LOG" 2>&1 ) &
  i=0
  while [ "$i" -lt 40 ]; do
    sleep 0.5
    if curl -fsS -o /dev/null "http://127.0.0.1:5173/map-editor.html" 2>/dev/null; then
      open_url "http://127.0.0.1:5173/map-editor.html"
      echo "Opened .gowmap editor at http://127.0.0.1:5173/map-editor.html (dev server left running)"
      exit 0
    fi
    i=$((i + 1))
  done
  echo "  attempt $attempt failed - dev server did not come up." >&2
done

echo "Failed to start the dev server." >&2
if grep -q "ETIMEDOUT" "$LOG" 2>/dev/null; then
  echo "" >&2
  echo "Cause: Vite crashed with a filesystem read timeout (ETIMEDOUT). Move the" >&2
  echo "project to a local folder (e.g. ~/Projects) and retry." >&2
fi
exit 1
