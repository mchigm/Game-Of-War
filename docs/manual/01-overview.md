# 01 — Overview

## What this is

NetInfantryGame is a **browser-only, peer-to-peer real-time infantry game**.
Enter a URL and play — no accounts, no backend, no developer cost. All
simulation, rendering, storage, and networking run on the player's device.

## Hard constraints (do not break)

- **$0 developer cost** — no server, database, domain, or paid relay. Static
  PWA on Cloudflare Pages. Any proposal needing an always-on server is wrong.
- **Local hardware** — simulation (Web Worker) and rendering (WebGL2, WebGPU opt-in)
  run entirely on the entering device.
- **No anti-cheat** (this stage) — signatures/hash chains exist for integrity
  and restore only, not validation.
- **Decentralized saves** — private (local + encrypted backups on friends),
  friend-history (signed append-only logs), global resource (signed CRDT).
- **Consoles out** — no general-purpose browser on PS5/Xbox/Switch. Target:
  Chromium, Android, iOS/iPadOS.

## Status

- P0 single-player · P1 storage · P2 5v5 (Trystero) · P3 replication · P4 global
  world · P5 polish — all implemented.
- M1 asset+audio pipeline · M2 manifest+authoring · M3 ship — done.
- Pyxel design sandbox linked to the engine via `design/tuning.json`.
- **57 tests / 20 files**, typecheck + build green.

## Stack & versions

| Tool | Version |
|---|---|
| TypeScript | 7.1.2 |
| Vite | 8.4.5 |
| Vitest | 5.1.2 |
| Babylon.js | 9.40.0 (`@babylonjs/core`, `loaders`, `serializers`) |
| Trystero | 0.27.0 (Nostr signaling) |
| pnpm | 10.32.1 (lockfile `pnpm-lock.yaml`) |
| Pyxel (sandbox) | 3.0.8, conda env `netinfantry-pyxel` (Python 3.12.16) |

## Repo tour

```
src/            TypeScript app (see 02-architecture)
  main.ts         entry — boot, loop, mode machine, UI wiring
  sim/            pure 30 Hz deterministic world (worker-transportable)
  workers/        sim Web Worker shell
  render/         Renderer interface + Babylon scene + camera
  audio/          Web Audio manager
  input.ts        keyboard + fixed LMB use (WASD move, arrows look, E+lean, Q/Tab/Space item controls)
  menu/           integrated menu (IM): I pauses + tab/function pane
  storage/        identity, signed logs, IndexedDB/OPFS, backups, sync
  net/            Trystero session, election, replication, bindings
  world/          CRDT, sector sharding, gossip, anchors
  assets/         asset manifest
  editor/         offline .glb model editor
design/tuning.json   shared gameplay constants (Pyxel ↔ engine)
public/          static assets (models, audio, ui, icons, sw.js, manifest)
assets-src/      editable sources (Pyxel .pyxres, models, textures)
tools/           make-models.mjs · export-pyxel.py · assets.mjs
infra/           seed-worker.ts (Cloudflare Durable Object reference)
pyxel-prototype/ Python/Pyxel design sandbox
docs/            this manual + plans
index.html       the game entry
model-editor.html  the model editor entry (dev tool)
```

## Doc map

- **`README.md`** — quick user overview + commands.
- **`AGENTS.md`** — rules and conventions for OpenCode agents.
- **`AUTHORING.md`** — how to author models/textures/music (drop-in contract).
- **`docs/manual/`** — this deep reference.
- **`docs/plans/`** — the M1–M3 asset-pipeline plan.
