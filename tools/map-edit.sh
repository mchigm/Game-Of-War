#!/usr/bin/env bash
# Open the LDtk web fork ("GameTools") map editor in the browser.
#
# Usage:  bash tools/map-edit.sh         (or: pnpm map:edit-page)
#
# The fork is a separate tool (tools/ldtk-web/) that compiles LDtk's Heaps
# renderer to JS and serves it on its own reserved port (6176) — it is NOT part
# of the shipped PWA. This script:
#   1. sets up the fork toolchain + vendored upstream if missing (`setup.sh`),
#   2. compiles the renderer (`haxe web.hxml`) if it isn't built,
#   3. serves tools/ldtk-web/web/ on port 6176 (reusing a running server),
#   4. opens http://127.0.0.1:6176/.
#
# The fork is still in spike (no working web build yet); until then the script
# surfaces the real blocker (missing toolchain / failed compile) instead of a
# confusing raw log dump.
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WEB_DIR="$ROOT/tools/ldtk-web"
URL_PATH="/"
PORT="${LDtk_PORT:-6176}"
LOG="${TMPDIR:-/tmp}/ldtk-web-dev.log"

open_url() {
  case "$(uname -s)" in
    Darwin) open "$1" ;;
    Linux) if command -v xdg-open >/dev/null 2>&1; then xdg-open "$1"; else echo "Open: $1"; fi ;;
    *) echo "Open: $1" ;;
  esac
}

# 1. Reuse an already-running fork server on the reserved port.
if curl -fsS -o /dev/null "http://127.0.0.1:$PORT$URL_PATH" 2>/dev/null; then
  open_url "http://127.0.0.1:$PORT$URL_PATH"
  echo "Opened LDtk web fork at http://127.0.0.1:$PORT$URL_PATH"
  exit 0
fi

# 2. Hoisted-path: an existing renderer.js just needs a server.
if [ ! -f "$WEB_DIR/web/renderer.js" ]; then
  # 2a. Vendored upstream source (setup.sh is idempotent: it skips an existing
  #     good clone and only re-clones a missing or incomplete one).
  if [ ! -f "$WEB_DIR/upstream/renderer.hxml" ]; then
    echo "Setting up the LDtk web fork (clone upstream + install Haxe deps)..." >&2
    bash "$WEB_DIR/setup.sh"
  fi

  # 2b. Compile the renderer. This is the fork's real build step and currently
  #     the point where the un-finished port surfaces.
  echo "Compiling the LDtk renderer (haxe web.hxml)..." >&2
  if ! ( cd "$WEB_DIR" && haxe web.hxml ) >"$LOG" 2>&1; then
    echo "Failed to compile the LDtk web fork (renderer.js not produced)." >&2
    echo "The fork is still in spike — see tools/ldtk-web/SPIKE.md for the exact" >&2
    echo "remaining platform work. Last compile errors (tail):" >&2
    tail -n 20 "$LOG" >&2 || true
    exit 1
  fi
fi

# 3. Serve the fork (static files) on the reserved port, reusing a live server.
echo "Starting the LDtk web fork server on 127.0.0.1:$PORT..." >&2
for attempt in 1 2; do
  ( cd "$WEB_DIR/web" && nohup python3 -m http.server "$PORT" >"$LOG" 2>&1 ) &

  i=0
  while [ "$i" -lt 40 ]; do
    sleep 0.5
    if curl -fsS -o /dev/null "http://127.0.0.1:$PORT$URL_PATH" 2>/dev/null; then
      open_url "http://127.0.0.1:$PORT$URL_PATH"
      echo "Opened LDtk web fork at http://127.0.0.1:$PORT$URL_PATH (server left running)"
      exit 0
    fi
    i=$((i + 1))
  done
  echo "  attempt $attempt failed — fork server did not come up." >&2
done

echo "Failed to start the LDtk web fork server." >&2
echo "Check the log: $LOG" >&2
exit 1
