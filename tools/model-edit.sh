#!/usr/bin/env bash
# Open the offline .glb model editor in the browser.
#
# Usage:  bash tools/model-edit.sh        (or: pnpm model:edit)
#
# Reuses a running dev server, or starts one (retrying once if the first start
# crashes on a transient filesystem read timeout) and opens the editor URL.
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
URL_PATH="/model-editor.html"
PORT="${NETINFANTRY_PORT:-5173}"
LOG="${TMPDIR:-/tmp}/netinfantry-dev.log"

open_url() {
  case "$(uname -s)" in
    Darwin) open "$1" ;;
    Linux) if command -v xdg-open >/dev/null 2>&1; then xdg-open "$1"; else echo "Open: $1"; fi ;;
    *) echo "Open: $1" ;;
  esac
}

# 1. Reuse an already-running dev server on any common port.
for p in "$PORT" 5173 5174 5175; do
  if curl -fsS -o /dev/null "http://127.0.0.1:$p$URL_PATH" 2>/dev/null; then
    open_url "http://127.0.0.1:$p$URL_PATH"
    echo "Opened model editor at http://127.0.0.1:$p$URL_PATH"
    exit 0
  fi
done

# 2. Start a dev server, retrying once (the first start can crash on a transient
#    filesystem read timeout when the project is on a network/iCloud-synced disk).
echo "Starting dev server (pnpm dev)..." >&2
for attempt in 1 2; do
  ( cd "$ROOT" && nohup pnpm dev >"$LOG" 2>&1 ) &

  i=0
  while [ "$i" -lt 40 ]; do
    sleep 0.5
    if curl -fsS -o /dev/null "http://127.0.0.1:$PORT$URL_PATH" 2>/dev/null; then
      open_url "http://127.0.0.1:$PORT$URL_PATH"
      echo "Opened model editor at http://127.0.0.1:$PORT$URL_PATH (dev server left running)"
      exit 0
    fi
    i=$((i + 1))
  done
  echo "  attempt $attempt failed — dev server did not come up." >&2
done

echo "Failed to start the dev server." >&2
if grep -q "ETIMEDOUT" "$LOG" 2>/dev/null; then
  echo "" >&2
  echo "Cause: Vite crashed with a filesystem read timeout (ETIMEDOUT). This" >&2
  echo "happens when the project is on a network or iCloud-synced disk. Move the" >&2
  echo "project to a local folder (e.g. ~/Projects) and retry." >&2
fi
exit 1
