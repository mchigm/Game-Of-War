# 04 — Testing

## Layout & runner

- **Vitest** in the **`node` environment** (no jsdom installed). Tests live next to code as
  `*.test.ts`; `vite.config.ts` sets `test.include = ['src/**/*.test.ts']`.
- Commands: `pnpm test` (all), `pnpm vitest run <file>` (one), `pnpm test:watch`.
- **281 tests across 49 files** (as of the current commit).

## What each test file proves

| File | Covers |
|---|---|
| `core/rng.test.ts` | `mulberry32` determinism + range |
| `sim/tick.test.ts` | fixed-step `TickClock` accumulation |
| `sim/world.test.ts` | determinism, forward movement, pickup scoring, multi-player control |
| `sim/items.test.ts` | item defs + bag rules (`too-big`/`too-heavy`/`full`), draw/holster state machine, Q toggle + Tab cycle (holster→draw swap), LMB hold/cancel/use timing, Space special gating + heal/consume, after-special holster vs restore, per-player isolation, mid-draw `WorldState` round-trip, lockstep checksum sensitivity, `moveInventoryItem` move/swap/reject/re-holster, alternative slot + instance stats round-trip |
| `inventory/slots.test.ts` | slot registry (hand/supplementary/application + carriers), pane rows, carrier-derived active slots (coat off), `canPlaceIn` hand-slot rules + mod placement policy hook |
| `inventory/inspection.test.ts` | AK-47 ammo/barrel tiles (no heat yet), count/state/heat reveal tiers (`hot → ~°C → °C`), heat glow levels, fallbacks |
| `text/parse.test.ts` | `#`/`@`/chat mode parsing, target resolution (`all`/slots/group reserved), mode previews, token ranges |
| `text/autocomplete.test.ts` | command/argument/key/value completion, `@` roster targets, `!` events, caret-range replacement, null for plain chat |
| `text/commands.test.ts` | CLI registry, help/echo/whoami/players/clear, `#set/#get/#unset/#reset` never persist |
| `settings/registry.test.ts` | typed session overrides: parse/clamp booleans, numbers, enums; unset/reset restore saved values |
| `net/text-router.test.ts` | host relay: broadcast excluding sender, direct slot delivery, host-local display, unknown slot drop |
| `render/math.test.ts` | matrices project the cube into clip space; cube vertex count |
| `net/config.test.ts` | STUN always present, TURN only when configured |
| `net/election.test.ts` | host = smallest peer id (deterministic, order-independent) |
| `net/replication.test.ts` | diverged-log reconciliation, backup pin/restore, **bandwidth-cap convergence** |
| `net/bindings.test.ts` | full cross-phase bind: logs + world + backup converge over memory transports |
| `storage/hash.test.ts` | SHA-256 + base64url + utf8 round-trips |
| `storage/identity.test.ts` | fingerprint, sign/verify, non-extractable private key |
| `storage/events.test.ts` | chain verify, tamper/seq/hash-link/wrong-key rejection |
| `storage/save.test.ts` | export→import round-trip (clean profile), tamper/version rejection |
| `storage/backup.test.ts` | AES-GCM round-trip, wrong key → null, tamper → null |
| `storage/sync.test.ts` | `planSync` in-sync / tail-send / request / fork; `applyRemoteEntries` |
| `storage/retention.test.ts` | Wi-Fi/charging gate + retention window |
| `world/crdt.test.ts` | sign/verify, LWW, G-counter, OR-set, arrival-order convergence |
| `world/sector.test.ts` | `sectorIdFor`, `sectorsNear` |
| `world/gossip.test.ts` | two-node divergence converges (counter sums) |
| `world/anchor.test.ts` | 3-peer convergence, anchor/seed survival, offline play + resync |
| `assets/manifest.test.ts` | manifest files exist on disk + service-worker precache sync + item-art (`<id>.shape/icon.svg`) resolution |

## What is NOT unit-tested (browser-only, manually checked)

- WebGPU/WebGL2 rendering, Babylon scene, camera feel, input (keyboard: WASD move, arrows look, E+←/→ lean).
- IndexedDB / OPFS persistence, `navigator.storage.persist()`, service worker caching.
- Web Audio playback (needs a user gesture + audio device).
- Real WebRTC/Nostr P2P (blocked by relay reachability on some networks).

Manual smoke: `pnpm dev`, open the game, press `I` for the diagnostics overlay, `V` to
toggle camera, use the music player (top-right) or Settings → Audio, and check the model
editor at `/model-editor.html`.

## Conventions

- Keep `src/sim` DOM-free and deterministic so it runs in the node env.
- ECDSA signatures are non-deterministic — when a test needs a shared prefix, slice it from
  the same chain rather than re-signing (see `sync.test.ts`).
- Byte helpers use `Bytes = Uint8Array<ArrayBuffer>` (see `storage/hash.ts`).
