#!/usr/bin/env bash
# Open the offline .glb model editor in the browser.
#
# Usage:  ./tools/model-edit.sh        (or: pnpm model:edit)
#
# If the Vite dev server is already running it's reused; otherwise a dev server
# is started in the background, then the editor URL opens once it responds.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
URL_PATH="/model-editor.html"
PORT="${NETINFANTRY_PORT:-5173}"
LOG="${TMPDIR:-/tmp}/netinfantry-dev.log"

open_url() {
  local url="$1"
  case "$(uname -s)" in
    Darwin) open "$url" ;;
    Linux)  if command -v xdg-open >/dev/null 2>&1; then xdg-open "$url"; else echo "Open: $url"; fi ;;
    *)      echo "Open: $url" ;;
  esac
}

# Reuse an already-running server on any common port.
for p in "$PORT" 5173 5174 5175; do
  if curl -fsS -o /dev/null "http://127.0.0.1:$p$URL_PATH" 2>/dev/null; then
    open_url "http://127.0.0.1:$p$URL_PATH"
    echo "Opened model editor at http://127.0.0.1:$p$URL_PATH"
    exit 0
  fi
done

# Not running → start one in the background and wait for it.
echo "No dev server running — starting \`pnpm dev\`…" >&2
( cd "$ROOT" && nohup pnpm dev >"$LOG" 2>&1 ) &
disown 2>/dev/null || true

for _ in $(seq 1 40); do
  sleep 0.5
  if curl -fsS -o /dev/null "http://127.0.0.1:$PORT$URL_PATH" 2>/dev/null; then
    open_url "http://127.0.0.1:$PORT$URL_PATH"
    echo "Opened model editor at http://127.0.0.1:$PORT$URL_PATH (dev server left running — stop with: pkill -f 'vite')"
    exit 0
  fi
done

echo "Failed to start the dev server." >&2
tail -n 20 "$LOG" >&2 || true
exit 1
