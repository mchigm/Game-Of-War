# NetInfantryGame — Developer Manual

Human-facing deep reference for the **current state** of the project
(P0–P5 + M1–M3 complete, 57 tests). If you only need to run it, read
[`README.md`](../../README.md). If you're an OpenCode agent, also read
[`AGENTS.md`](../../AGENTS.md). If you're making art/audio, read
[`AUTHORING.md`](../../AUTHORING.md).

## Chapters

| # | File | What it covers |
|---|---|---|
| 01 | [01-overview.md](01-overview.md) | goals, constraints, status, stack, folder tour |
| 02 | [02-architecture.md](02-architecture.md) | runtime flow, sim, render, input, storage, networking, global world |
| 03 | [03-assets-audio.md](03-assets-audio.md) | manifest, glTF rule, tools, Pyxel sandbox + tuning link, model editor, audio |
| 04 | [04-testing.md](04-testing.md) | test layout, running tests, browser-only checks, limitations |
| 05 | [05-build-and-ship.md](05-build-and-ship.md) | build, service worker, deploy, troubleshooting |

## Commands for every task

**App / game**

| Task | Command |
|---|---|
| Install dependencies | `pnpm install` |
| Start dev server | `pnpm dev` → http://127.0.0.1:5173 |
| Play single-player | open `http://127.0.0.1:5173/` |
| Host a room / join a room | open `http://127.0.0.1:5173/#host` · `/#join=CODE` |
| Model editor (offline `.glb` tuner) | open `http://127.0.0.1:5173/model-editor.html` |
| Production preview (service worker active) | `pnpm build && pnpm preview` |
| Deploy to Cloudflare Pages (needs account) | `pnpm deploy` |

**Verify**

| Task | Command |
|---|---|
| Typecheck only | `pnpm typecheck` |
| All tests | `pnpm test` |
| One test file | `pnpm vitest run src/sim/world.test.ts` |
| Watch mode | `pnpm test:watch` |
| Typecheck + production build | `pnpm build` |
| Check the manual is up to date | `pnpm check:manual` |

**Assets / design**

| Task | Command |
|---|---|
| Regenerate models + Pyxel WAVs + `.pyxres` + UI atlas | `pnpm assets` |
| Models only | `node tools/make-models.mjs` |
| Pyxel export only (stems + PNG + `.pyxres`) | `conda run -n netinfantry-pyxel python tools/export-pyxel.py` |
| Open the Pyxel pixel-art/chiptune editor | `pnpm pyxel:edit` **or** `./tools/pyxel-edit.sh` |
| Pyxel design sandbox (window) | `conda run -n netinfantry-pyxel python pyxel-prototype/main.py` |
| Sandbox headless self-test | `conda run -n netinfantry-pyxel python pyxel-prototype/main.py --smoke` |
| Recreate conda env / install Pyxel | `conda create -n netinfantry-pyxel python=3.12` · `conda run -n netinfantry-pyxel pip install pyxel` |

**Git**

| Task | Command |
|---|---|
| State / history | `git status --short` · `git log --oneline` |
| Commit | `git add -A && git commit -m "…"` |

In-game keys: **WASD** move · **arrows** look (↑ look up, ↓ look down, ← look left, → look right) ·
**E+←/→** lean · **Shift** sprint · **V** camera toggle · **Q** draw/holster item · **Tab** cycle item slot ·
**LMB** use item · **Space** use special · **I** menu (game keeps running; **Esc** closes) ·
**F1** diagnostics. Music: keyboard **media keys** (⏮ ⏯ ⏭ · stop · volume up/down/mute) or the player widget.

**Text window** (IM → Text, stays open when the IM closes): plain text = chat ·
`#` = command / CLI (`#help`, `#set key value` …) · `@all`/`@0–9` = targeted chat ·
Tab completes, ↑/↓ browse. `#set` tunes settings for the session only (never saved;
`#reset` restores, or it resets on a new game). Optional quick-toggle keys:
Settings → Quick toggles (all disabled by default — you assign them).

**Inventory** (IM → Items): 4×4 grid — hand slots (Primary/Secondary/Special/
Alternative), vest supplementary slots and carrier application slots. Filled slots
show dynamic item tiles (side-view silhouette + colour icon, description, inspection
tiles revealed on hover/click); drag items between hand slots. The AK-47 is the
current testing-only placeholder. Backpack contents and ground pickups are reserved
(issues #16/#13).

## Keeping the manual fresh

A **pre-commit hook** (`simple-git-hooks` → `node tools/check-manual.mjs`) warns when a
commit changes code/config/asset files but **not** the docs (`docs/manual/`, `README.md`,
`AGENTS.md`, `AUTHORING.md`). Set `MANUAL_STRICT=1` to make it block instead of warn.
Run `pnpm check:manual` anytime (it checks the staged files); the wiring itself is
verified by `src/manual-freshness.test.ts`.

## Glossary

- **tick** — one fixed 30 Hz simulation step (`src/sim/tick.ts`).
- **snapshot** — the worker's authoritative world state sent every tick (`SnapshotMessage`).
- **host-authoritative star** — 5v5 topology: one elected peer runs the sim; clients send input, host broadcasts snapshots.
- **host election** — deterministic: lexicographically smallest peer id wins.
- **anti-entropy** — the log-sync protocol (exchange heads, send only missing entries, deterministic fork resolution).
- **CRDT** — conflict-free replicated data type; the global world is a set of signed CRDT ops merged deterministically.
- **LWW register / G-counter / OR-set** — the three CRDT primitives in `src/world/crdt.ts`.
- **Lamport clock** — per-op logical timestamp that orders LWW writes deterministically.
- **sector** — a shard of the global world (`sectorIdFor`); peers sync only nearby sectors.
- **anchor** — an always-on volunteer peer that holds the world and snapshots it to a seed.
- **seed** — a dumb blob store for world snapshots (`SnapshotSeed`; production = Cloudflare Durable Object).
- **manifest** — `src/assets/manifest.ts`, the single source of truth for model/audio filenames.
- **quality scale** — frame-time-driven render-resolution multiplier (auto-quality).
- **fingerprint** — SHA-256 of the canonical identity public key (stable device id).

## File index (by responsibility)

| Area | Files |
|---|---|
| Simulation | `src/sim/{tick,types,protocol,world}.ts`, `src/workers/sim.worker.ts` |
| Rendering | `src/render/{renderer,camera,babylon-scene}.ts` (+ superseded `webgpu.ts`/`webgl2.ts`/`math.ts`) |
| Input | `src/input.ts` |
| Audio | `src/audio/{audio,queue,playlist,player-ui,media-keys,spatial}.ts` |
| Storage | `src/storage/*` (identity, events, db, repo, backup, sync, save, retention, storage) |
| Networking | `src/net/*` (session, election, messages, transport, replication, bindings, config, network) |
| Global world | `src/world/*` (crdt, sector, gossip, anchor) |
| Assets | `src/assets/manifest.ts` (+ generated `manifest.generated.ts`), `tools/*`, `assets-src/{audio,models,ui,pyxel}`, `public/assets/*`, `design/tuning.json` |
| Editor | `src/editor/main.ts`, `model-editor.html` |
