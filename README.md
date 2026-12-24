# NetInfantryGame

Browser-only, peer-to-peer real-time infantry game. **Enter a URL and play** — no accounts, no backend, no developer cost. All simulation, rendering, storage, and networking run on player devices.

## Status

P0–P5 implemented and unit-verified (53 tests):

- **P0** — single-player slice: WebGPU renderer (WebGL2 fallback), 30 Hz sim Web Worker, 1st/3rd-person camera, installable PWA.
- **P1** — identity + saves: non-extractable ECDSA identity in IndexedDB, signed hash-chained event log, content-addressed OPFS blobs, self-verifying save export/import.
- **P2** — 5v5 networking: Trystero (Nostr signaling) over WebRTC, host-authoritative star, deterministic host election, room codes, spectators.
- **P3** — friend-history replication: anti-entropy (head exchange, missing-tail sync, deterministic fork resolution), AES-GCM encrypted backups pinned on friends, battery/Wi-Fi gating, bandwidth caps.
- **P4** — global persistent world: signed CRDT ops (LWW/G-counter/OR-set), sector sharding, gossip overlay, anchor nodes + free-tier Durable Object snapshot seed.
- **P5** — polish: free STUN / optional free-quota TURN, auto-quality resolution scaling, telemetry-free diagnostics (`I`), mobile layout.

Remaining: live two-browser WebRTC validation (needs a network with reachable Nostr relays) and Cloudflare Pages deployment.

## Commands

Requires Node ≥ 22 and pnpm.

```bash
pnpm install
pnpm dev          # dev server → http://127.0.0.1:5173
pnpm typecheck    # tsc --noEmit
pnpm test         # vitest run (all tests)
pnpm build        # typecheck + production build → dist/
```

## Playing

| Mode | How |
|---|---|
| Single-player (default) | just open the URL |
| Host a 5v5 room | open `#host`, share the code shown in the HUD |
| Join a room | open `#join=CODE` (or press the Join button) |

Controls: **WASD/arrows** move, **mouse** (click to lock) look, **V** camera toggle, **Shift** sprint, **I** diagnostics, **Q**-equivalent quit.

## Architecture

```
src/
  core/       seeded RNG, math
  sim/        pure deterministic 30 Hz world (multi-player), worker protocol
  workers/    sim Web Worker
  render/     renderer interface, WebGPU + WebGL2 backends, camera, math
  input/      keyboard/mouse, camera toggle
  storage/    identity, IndexedDB + OPFS, signed logs, backups, save import/export
  net/        Trystero session, host election, replication engine, bindings, network policy
  world/      CRDT, sector sharding, gossip, anchors + snapshot seed
infra/        reference Cloudflare Worker seed (separate deployable)
pyxel-prototype/  Python/Pyxel design sandbox (conda env `netinfantry-pyxel`)
```

Hard constraints (see `AGENTS.md` for the full rules):

- **$0 developer cost** — no server, database, domain, or paid relay. Static PWA on Cloudflare Pages.
- **Local hardware** — simulation and rendering run entirely on the player's device.
- **No anti-cheat** (at this stage) — signatures/hash chains exist for integrity and restore only.
- **Decentralized saves** — private (local + encrypted backups on friends), friend-history (signed logs), global resource (CRDT).

## Design sandbox (Pyxel)

```bash
conda run -n netinfantry-pyxel python pyxel-prototype/main.py        # window
conda run -n netinfantry-pyxel python pyxel-prototype/main.py --smoke  # headless check
```

Tune movement/pickup feel live (`[ ]` speed, `, .` pickup radius, `R T` enemy speed, `U` reset), then port the numbers into `src/sim/world.ts`.

## Known limitations

- Host migration re-inits the world (no authoritative-state handoff yet).
- Mobile is layout-polished but keyboard-only (no touch joystick).
- No friend-list UI yet (replication machinery is ready).
- Cross-device identity recovery (passkey/QR) is deferred.
