# NetInfantryGame

Browser-only, peer-to-peer real-time infantry game. **Enter a URL and play** — no accounts, no backend, no developer cost. All simulation, rendering, storage, and networking run on player devices.

**Docs:** [`docs/manual/`](docs/manual/) (developer manual) · [`AUTHORING.md`](AUTHORING.md) (asset creation) · [`AGENTS.md`](AGENTS.md) (agent rules).

## Status

P0–P5 implemented and unit-verified (57 tests), plus the asset pipeline and ship milestones:

- **P0** — single-player slice: Babylon.js renderer (WebGL2, WebGPU opt-in), 30 Hz sim Web Worker, 1st/3rd-person camera, installable PWA.
- **P1** — identity + saves: non-extractable ECDSA identity in IndexedDB, signed hash-chained event log, content-addressed OPFS blobs, self-verifying save export/import.
- **P2** — 5v5 networking: Trystero (Nostr signaling) over WebRTC, host-authoritative star, deterministic host election, room codes, spectators.
- **P3** — friend-history replication: anti-entropy (head exchange, missing-tail sync, deterministic fork resolution), AES-GCM encrypted backups pinned on friends, battery/Wi-Fi gating, bandwidth caps.
- **P4** — global persistent world: signed CRDT ops (LWW/G-counter/OR-set), sector sharding, gossip overlay, anchor nodes + free-tier Durable Object snapshot seed.
- **P5** — polish: free STUN / optional free-quota TURN, auto-quality resolution scaling, telemetry-free diagnostics (`I`), mobile layout.
- **M1** — asset & audio pipeline: `pnpm assets` (placeholder `.gltf` models + Pyxel chiptune WAVs), Web Audio (music + SFX), Babylon renders entity models.
- **M2** — asset manifest + authoring contract: `src/assets/manifest.ts` (single source of truth), per-channel music stems, Pyxel art export, offline `.glb` model editor.
- **M3** — ship: cache-first service worker (precached assets), trimmed glTF loader, diagnostics (models/audio), deploy script.

Remaining: live two-browser WebRTC validation (needs a network with reachable Nostr relays).

## Commands

Requires Node ≥ 22 and pnpm.

```bash
pnpm install
pnpm dev          # dev server → http://127.0.0.1:5173
pnpm typecheck    # tsc --noEmit
pnpm test         # vitest run (all tests)
pnpm build        # typecheck + production build → dist/
pnpm assets       # regenerate placeholder models + Pyxel chiptune WAVs
pnpm map:pack     # pack design/maps/<id>/ → public/maps/<id>.gowmap
pnpm model:edit   # open the offline .glb model editor (./tools/model-edit.sh)
pnpm map:edit-page # open the map editor (LDtk fork on :6176, or .gowmap editor fallback)
pnpm pyxel:edit   # open the Pyxel pixel-art/chiptune editor on the repo resource
pnpm deploy       # Cloudflare Pages alternative (wrangler pages deploy dist, needs a Cloudflare account)
```

Dev tools (served by `pnpm dev`):
- **Model editor** — `pnpm model:edit` → `http://127.0.0.1:5173/model-editor.html` (offline `.glb` tuner).
- **Map editor (LDtk web fork "GameTools")** — `pnpm map:edit-page` → builds (`haxe web.hxml`) + serves the fork on `http://127.0.0.1:6176/`; falls back to the `.gowmap` editor at `/map-editor.html` if not built. The fork renders a level in-browser with zero exceptions and demonstrates the full spike loop — paint an IntGrid cell + save back to `.ldtk` (Blob download) — via browser shims, vendored jQuery/`pako`, and `format`/upstream patches. See `tools/ldtk-web/SPIKE.md`.

Demo: open `?map=demo&enemies=0&items=6` for a single-player plaza with no enemies
(authored walls/cover/water + pickup items) — see `design/maps/demo/`.

## Deploy

Push to `main` and GitHub Actions publishes the production build to
**https://mchigm.github.io/Game-Of-War/** (`.github/workflows/deploy.yml`). The build is
sub-path aware (`PAGES_BASE=/Game-Of-War/`), so it runs under any base path. Cloudflare Pages
remains available as an alternative via `pnpm deploy`.

## Playing

| Mode | How |
|---|---|
| Single-player (default) | just open the URL |
| Host a 5v5 room | open `#host`, share the code shown in the HUD |
| Join a room | open `#join=CODE` (or press the Join button) |

Controls: **WASD** move, **arrows** look, **V** camera toggle, **Shift** sprint, **E+arrows** lean, **Q** draw/holster item, **Tab** cycle item slot, **LMB** use item, **Space** special item, **I** menu, **M** mute. **Items tab**: inventory grid (hand / supplementary / application slots) with dynamic item tiles — silhouette + colour icon, inspection tiles (hover/click), drag items between hand slots; the AK-47 is a testing-only placeholder. **Text window**: IM → **Text** — chat, `#` commands (CLI), `@all` / `@<player>` targets; optional quick-toggle keys in Settings → Quick toggles.

## Architecture

```
src/
  core/       seeded RNG, math
  sim/        pure deterministic 30 Hz world (multi-player), worker protocol
  workers/    sim Web Worker
  render/     renderer interface + babylon-scene (Babylon.js WebGL2, WebGPU opt-in)
  audio/      Web Audio manager (music + SFX, gesture-unlocked)
  input/      keyboard/mouse, camera toggle
  storage/    identity, IndexedDB + OPFS, signed logs, backups, save import/export
  net/        Trystero session, host election, replication engine, bindings, network policy
  world/      CRDT, sector sharding, gossip, anchors + snapshot seed
public/assets/  models/*.gltf · audio/*.wav (copied from assets-src/ by `pnpm assets`)
assets-src/    drop-in asset folder: audio/ · models/ · ui/ · pyxel/ · generators/
tools/        make-models.mjs · export-pyxel.py · scan-assets.mjs · assets.mjs
infra/        reference Cloudflare Worker seed (separate deployable)
pyxel-prototype/  Python/Pyxel design sandbox (conda env `netinfantry-pyxel`)
```

Hard constraints (see `AGENTS.md` for the full rules):

- **$0 developer cost** — no server, database, domain, or paid relay. Static PWA on GitHub Pages (or Cloudflare Pages).
- **Local hardware** — simulation and rendering run entirely on the player's device.
- **No anti-cheat** (at this stage) — signatures/hash chains exist for integrity and restore only.
- **Decentralized saves** — private (local + encrypted backups on friends), friend-history (signed logs), global resource (CRDT).

## Design sandbox (Pyxel)

```bash
conda run -n netinfantry-pyxel python pyxel-prototype/main.py        # window
conda run -n netinfantry-pyxel python pyxel-prototype/main.py --smoke  # headless check
```

Tune movement/pickup feel live (`[ ]` speed, `, .` pickup radius, `R T` enemy speed, `U` reset), then press **`P`** to save the values back to `design/tuning.json` — the same file `src/sim/world.ts` reads, so your Pyxel tuning drives the real game with no manual porting.

## Known limitations

- Babylon 9.40 WebGPU logs `[Frame 0] Destroyed texture used in a submit` warnings at startup (self-suppressing, non-functional; macOS swapchain). WebGL2 fallback is clean.
- Host migration re-inits the world (no authoritative-state handoff yet).
- Mobile is layout-polished but keyboard-only (no touch joystick).
- No friend-list UI yet (replication machinery is ready).
- Cross-device identity recovery (passkey/QR) is deferred.
