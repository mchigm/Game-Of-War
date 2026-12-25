#!/usr/bin/env bash
# Open the offline .gowmap map editor in the browser.
#
# Usage:  ./tools/map-edit.sh         (or: pnpm map:edit-page)
#
# The editor is a Vite-served page, so this needs `pnpm dev` running (or it
# offers to start it). On macOS the URL opens in the default browser.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
URL_PATH="/map-editor.html"
DEFAULT_PORT="${NETINFANTRY_PORT:-5173}"

open_url() {
  local url="$1"
  case "$(uname -s)" in
    Darwin) open "$url" ;;
    Linux)  if command -v xdg-open >/dev/null 2>&1; then xdg-open "$url"; else echo "Open: $url"; fi ;;
    *)      echo "Open: $url" ;;
  esac
}

for port in "$DEFAULT_PORT" 5173 5174 5175; do
  if curl -fsS -o /dev/null "http://127.0.0.1:$port$URL_PATH" 2>/dev/null; then
    open_url "http://127.0.0.1:$port$URL_PATH"
    echo "Opened map editor at http://127.0.0.1:$port$URL_PATH"
    exit 0
  fi
done

echo "No dev server found on $DEFAULT_PORT/5173/5174/5175." >&2
echo "Start it with: pnpm dev" >&2
echo "Then run: ./tools/map-edit.sh" >&2
exit 1
