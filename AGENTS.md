# AGENTS.md

Browser-only, peer-to-peer real-time infantry game. TypeScript + Vite, pnpm. P0–P5 implemented; **M1 (asset + audio pipeline)** adds the Babylon.js renderer (WebGL2, WebGPU opt-in), a Web Audio module, and `pnpm assets` (Pyxel art/audio export + placeholder models). Remaining: live WebRTC two-browser validation on a relay-reachable network; M2 (real authored models/textures); M3 (ship).

Custom agents live in `.opencode/agents/` (auto-discovered). `artifact-dev` (`.opencode/agents/artifact-dev.md`, `mode: all`) is the specialist for developing game assets and features — delegate artifact/feature work to it.

## Commands

Use pnpm (lockfile is `pnpm-lock.yaml`; `packageManager` pins pnpm). Toolchain: TypeScript 7.1.2, Vite 8.4.5, Vitest 5.1.2, no framework.

- `pnpm dev` — Vite dev server.
- `pnpm typecheck` — `tsc --noEmit`.
- `pnpm test` — `vitest run`, all `src/**/*.test.ts`.
- `pnpm vitest run src/sim/tick.test.ts` — run one test file.
- `pnpm build` — `pnpm typecheck && vite build`. It does **not** run tests; run `pnpm test` separately.
- `pnpm assets` — regenerates placeholder `.gltf` models (`tools/make-models.mjs`) and renders Pyxel chiptune WAVs + the editable `.pyxres` (`tools/export-pyxel.py` via conda env `netinfantry-pyxel`).

No linter/formatter, CI, or backend config exists. Do not add tooling that implies a server.

## Architecture constraints (already decided — do not "solve" these with a backend)

- **Zero cost for the developer/distributor.** No app server, database, accounts service, or paid relay. Static PWA on GitHub Pages (or Cloudflare Pages); player identity is a WebCrypto keypair in IndexedDB; signaling via public relays (Trystero over Nostr is the intended default); STUN free; TURN only as a last-resort fallback within free quotas. Any proposal that needs an always-on server of ours is wrong for this repo.
- **All compute and storage stay on player devices.** Simulation in Web Workers; WebGL2 rendering (WebGPU opt-in via `?webgpu=1`). Nothing server-authoritative.
- **Modes**: single-player needs no network; 5v5 is a WebRTC DataChannel host-authoritative star (host elected by device/RTT, with host migration on disconnect); global/server mode is a P2P gossip overlay with signed CRDT ops and volunteer anchor tabs — there is no canonical server.
- **Cheating is out of scope for now.** Do not add anti-cheat or server validation. Keep signatures and hash chains for integrity/restore only.
- **Save layers**: local-first IndexedDB + OPFS. Private resource stays local (encrypted backups may sit on friends' devices); friend history is a signed, append-only, hash-chained log synced by anti-entropy when both peers are online; global resource is signed CRDT ops merged deterministically. Call `navigator.storage.persist()`; storage may be evicted.
- **Runtime reality**: target PC and mobile browsers only (consoles have no general browser). On iOS, backgrounding suspends WebRTC — disconnect, reconnect, and host migration are normal paths, not error cases. Some NAT/CGNAT peers cannot connect without TURN; degrade to spectator/local snapshot rather than failing.

## Code conventions

- `src/sim/` is pure simulation: no DOM, no timers, no implicit `Date.now()`. Advance only through `TickClock` (`src/sim/tick.ts`, 30 Hz) so behavior is independent of render rate and testable in Vitest's `node` environment.
- Tests live next to code as `*.test.ts`. Vitest runs in the `node` environment by default and jsdom is not installed — keep sim tests DOM-free, or add a DOM environment deliberately if a test truly needs one.
- TypeScript is strict with `verbatimModuleSyntax` (use `import type`), `noUncheckedIndexedAccess`, and `noUnusedLocals/Parameters`. Relative imports include the `.ts` extension (`allowImportingTsExtensions`).
- Module boundaries: `src/core` (RNG, math, shared types, **physics toolkit** — `src/core/physics.ts`: unit conversions for time/length/mass/temperature/density + kinematics/dynamics formulas, SI units, pure), `src/sim` (pure deterministic rules/tick, multi-player capable, worker-transportable; **items/inventory** — `src/sim/items.ts` holds data-driven item defs (physics mass/bulk/collider, behaviour, model + hand anchor) and the per-player three-slot inventory (primary/secondary/special, one item per slot, no stacking) with a held-item state machine serialized in `WorldState`; invalid-pickup rules (`too-big`/`too-heavy`/`full`) live in `canHold`, but ground pickups, item feel, backpack and the Actions-menu after-special override are future issues; **humanoid hitboxes** — `src/sim/hitbox.ts`: per-part boxes/oval/cylinder/ellipsoid + lean- and yaw-aware collision footprint (the whole-body `Aabb` is the axis-aligned bound of the yaw-rotated footprint; `orientedFootprintsOverlap` is SAT, facing-aware), shared by players and enemies; the HEAD part rotates with the view (`headYaw`), arms/legs are static for now — issues #10/#11), `src/workers` (worker shells), `src/render` (renderer interface + `babylon-scene.ts` — Babylon.js WebGL2 (WebGPU opt-in); the old `webgpu.ts`/`webgl2.ts`/`math.ts` are superseded but kept for reference), `src/audio` (Web Audio manager), `src/input` (keyboard + fixed LMB use on the canvas only, no pointer-lock: WASD move, arrows look, E+arrows lean — E+←/→ sideways, E+↑ look over, E+↓ focus ground —, V camera toggle; **item controls** — Q draw/holster, Tab cycle primary↔secondary, Space auto-draw+use the event-conditional special, LMB use (held levels; suspended while IM is open; `z x c f` stay reserved); **double-tap gestures** — 2×W auto-sprints while held, 2×S tip-walks backwards (window + speed from Settings → Controls); **head/body split view** — the view is the head, turning ±85° forces the body to catch up to ≤15° off, sprint START resets the head to the body and then keeps it fixed while sprinting (turning rotates both) — `src/render/headlook.ts`), `src/settings` (view prefs — invert axes + per-direction sensitivity in rad/s; movement prefs — invert strafe/forward-back + per-key speed multipliers; **keybindings** — rebindable keys as KeyboardEvent.code (item actions: draw/cycle/special; LMB is fixed); **IM settings** — default tab; **item settings** — after-special behaviour (`holster` default / `restore`); localStorage, sanitized — no telemetry), `src/menu` (integrated menu: `IM_TABS` extensible by mods, `IM_FUNCTIONS` fixed at ten — Text (chat / `#` CLI / `@` targets) + Calculator functions —, behaviour-pack tunable per tab), `src/text` (Text window — draggable, non-modal, survives IM close: pure `parse.ts` (`#`/`@`/chat modes), pure `autocomplete.ts` (progressive Tab completion), pure `commands.ts` (CLI registry incl. `#set/#get/#unset/#settings/#reset` + helper/debug commands `#cmds/#about/#state/#fps/#map/#id/#diag/#net/#hitbox` over optional injected hooks), bounded `log.ts`, DOM in `ui.ts`; chat is host-relayed over session `text`/`chat` actions with pure routing in `src/net/text-router.ts`; session-only settings overrides live in `src/settings/registry.ts` and reset on new game; optional **quick-toggle keys** — Settings → Quick toggles, all disabled by default, user-assigned), `src/calc` (scientific calculator: pure evaluator `eval.ts` — arithmetic, complex, lists/statistics, logic, Wolfram/LaTeX preprocessing, **Ans**, **variables a–Z** (values + lambda-style `f(x)=…` function defs), sample stddev — plus the modal UI `ui.ts`: **draggable** window, 3-line display, cursor keys, number input, graphical buttons, copy/paste, **FUNC menus** (click / number key / Enter) and a **statistic data table** (1/2/3-D with frequencies, editable via `memory`); modes Standard/Complex/Graphical/Logical/Statistic/Algebra|LinAlg|Calculus — Graphical + Algebra reserved, issue #12), `src/storage` (identity, IndexedDB/OPFS, signed hash-chained logs, save export/import), `src/net` (Trystero session, host election, wire messages).
- Storage byte types use `Bytes = Uint8Array<ArrayBuffer>` from `src/storage/hash.ts` (WebCrypto's `BufferSource` rejects `Uint8Array<ArrayBufferLike>` under the strict typed-array generics).
- Identity private key is non-extractable ECDSA P-256; save exports are self-verifying (carry the public JWK) and reject tampered logs.
- The main thread never mutates sim state; it reads the worker's snapshots and interpolates between the last two for rendering. All state changes happen in the sim worker via the message protocol in `src/sim/protocol.ts`.
- **Inventory (Phase 1)**: every player starts with `DEFAULT_LOADOUT` (rifle / pistol / bandage); the sim detects press/hold/release from the held input levels (`InputState.draw/cycle/use/special`), `InputState.afterSpecial` carries the Settings preference, and snapshots carry `held` summaries (`HeldSummary`) for the hotbar (bottom-centre, shown only while the IM is open — hidden during active play) + hand model. The bandage's special condition is `hpBelow 40`; there is no damage system yet, so Space stays gated in normal play (tests wound via serialize/deserialize). Existing walk-over score pickups are untouched and never enter the inventory. The IM **Items** tab shows the Inventory section with a press-and-hold button right under it (held 3.0 s → opens the reserved backpack panel; UI-only, session state; `src/menu/im.ts` exposes `BACKPACK_HOLD_MS`); the horizontal tab formerly "Backpack & Cosmetics" is now **Cosmetics**.
- **Demo map stays current**: `design/maps/demo/` is the feature showcase (regenerate with `pnpm map:demo`, play with `?map=demo`). Every new map feature must be demonstrated there — edit `tools/make-demo-map.mjs` AND extend the coverage assertions in `src/sim/demo.test.ts`, which fail when the map falls behind. Map settings are demonstrated across demo (`settings.camera.firstPersonOnly: false`) and sample (`true` — locks the camera to first person). No feature deletions are planned, so coverage only grows.
- `navigator.gpu` / WebGPU types come from the DOM lib; no `@webgpu/types` needed.

## Locked decisions (2026-12-23)

- **Babylon.js runtime** (WebGL2 default, WebGPU opt-in via `?webgpu=1`) — revised from the earlier "thin custom renderer, no engine dependency" decision. The sim worker, storage, and networking layers are unchanged.
- P0 (single-player slice) is built before any networking.
- Global world must persist with zero player tabs open: volunteer anchors (always-on peer running the same code headless; 2+ for redundancy) plus an optional free-tier Cloudflare Durable Object snapshot seed as a dumb blob store (no game logic, swappable adapter).
- Desktop-first: Chromium is the primary target; mobile is playable but not a performance target (WebGL2 = reduced quality).

## P2 networking (implemented — known limitations)

- Trystero (`joinRoom({ appId, password: code }, roomId)`) over public Nostr relays; `src/net/session.ts` wraps it. Wire actions: `input` (client→host), `snapshot` (host→all), `assign` (host→peer). Host election = lexicographically smallest peer id (`src/net/election.ts`).
- Host runs the 10-player authoritative world in the existing sim worker; clients send inputs and render host snapshots. Spectator = `assign` with `playerId = -1`.
- **Host migration (step 1)**: `ReplicatedHost` (`src/net/replicated-host.ts`) tracks per-peer
  heartbeats (`lastHeard`), elects the smallest responsive peer id, and promotes on leader
  silence; the new host resumes from the last `WorldState` (`World.serializeState`/
  `deserializeState` — entities, scores, AI, RNG, tick), so migration no longer resets the
  world. Full lockstep mesh (step 2) is implemented in `src/net/lockstep.ts`
  (tick-sequenced broadcast inputs, neutral for idle peers, quantized state checksum).
  The Trystero adapter is wired: `session.ts` adds a `state` action (`broadcastState`/
  `onState`), the host heartbeat-broadcasts its authoritative `WorldState` and a promoted
  host resumes via the worker's `restore-state` (`World.deserialize`). The live two-browser
  test (Debug P2) is still pending.

## P3 replication (implemented — transport-agnostic)

- `src/storage/sync.ts` (anti-entropy: head exchange, send missing tail, deterministic fork resolution), `src/storage/backup.ts` (AES-256-GCM encrypted backups), `src/storage/retention.ts` (Wi-Fi/charging gate + retention window).
- `src/net/transport.ts` (`ReplicationTransport` + `MemoryTransport`) and `src/net/replication.ts` (`ReplicationEngine`: reconcile logs, verify chains, pin/restore encrypted backups). The engine is transport-agnostic; P2's WebRTC still needs a `ReplicationTransport` adapter to actually connect peers over the internet.
- Fork reconciliation is deterministic (longer chain wins; else lexicographically smaller head). Retention trimming a hash chain breaks `verifyChain` continuity — apply to whole superseded logs or via a signed checkpoint (deferred).

## P4 global world (implemented — core, transport-agnostic)

- `src/world/crdt.ts`: signed CRDT ops (LWW register, G-counter, observe-remove set) with deterministic `applyOps` (dedup by op id, sort by lamport/owner/seq) — converges regardless of arrival order. `createOp`/`verifyOp` sign/verify with the identity key.
- `src/world/sector.ts`: sector sharding (`sectorIdFor`, `sectorsNear`) for nearby-shard sync.
- `src/world/gossip.ts`: `WorldGossip` (per-sector op store + owner-seq vectors) + `diffSummaries` (decides what to pull/push) + `GossipPeer` (announce/pull/apply with verification) + world serialization (`worldToBytes`/`worldFromBytes`). Ops are verified by the caller via `crdt.verifyOp`.
- `src/world/anchor.ts`: `SnapshotSeed` interface + `MemorySnapshotSeed` + `Anchor` (holds a world, periodically snapshots to the seed, `restoreFromSeed` on startup). 2+ anchors = redundancy; the real seed is the free-tier Cloudflare Worker in `infra/seed-worker.ts` (separate deployable, not in the app tsconfig).

## Binding layer (all phases wired)

- `src/net/session.ts` exposes `replicationTransport()` / `gossipTransport()` adapters over Trystero actions (`repl`, `gossip`) and a `hello` action exchanging `{ fingerprint, publicJwk }` so peers can verify each other's ops/logs.
- `src/net/bindings.ts` `createPeerBindings` glues P3 `ReplicationEngine` + P4 `GossipPeer` over those transports; log verification is logId-aware (`ReplicationEngine.verifyLog`, logId = owner fingerprint) and CRDT ops are verified against `op.owner` via `resolveKey` (fed by hello messages). `SnapshotSeed` is the swappable seed interface.
- `StorageService` gained `backupKey` (AES-GCM, persisted), `privateSaveBytes()`, and `friendLogs()` (a `LogStore` over the `fh:` prefix in IndexedDB).
- `main.ts` in host/client mode: hello broadcast on join, announce (log heads + world summary + encrypted private-save pin) on peer join and every 10 s; the host records a signed `inc` CRDT op for global pickups on score increase.
- URL shortcuts: `#host` creates a room; `#join=CODE` joins one (also via `hashchange`). Two peers that have not met yet each self-elect as host — this resolves when signaling connects them (smallest peer id wins).
- Trystero types require JSON-serializable payloads; message types with `unknown` fields need `makeAction<...>(name as never)` casts (see `session.ts`).

## Asset & audio pipeline (M1)

- `src/render/babylon-scene.ts`: Babylon.js engine (WebGL2 default, WebGPU opt-in via `?webgpu=1`) conforming to the shared `Renderer` interface; `main.ts` keeps driving its own rAF + snapshot interpolation, this layer only positions one node per entity and calls `scene.render()`. Per-entity `model` (kind) loads `public/assets/models/<kind>.gltf` and falls back to a colored box.
- `src/audio/audio.ts`: renderer-independent Web Audio manager (`AudioManager` + singleton `audio`): decode OGG/MP3/WAV, a **music player** (play/pause, prev/next, seek, shuffle, repeat, music-only volume) over a **session-only playlist** (built-in `adventure.mp3` + `legacy_music.wav`), one-shot SFX, volume/mute, and a **directional/surrounding layer** (`playSfxAt` / `startAmbient` fold into a 4-channel 3.1 bus — L, C, R + LFE; the listener is the camera), unlocked on first user gesture. Track math lives in `src/audio/queue.ts` (pure, unit-tested); spatial math (azimuth / distance / 3.1 fold-down) lives in `src/audio/spatial.ts` (pure, unit-tested); the HUD widget is `src/audio/player-ui.ts`; keyboard **Fn/media keys** (previous / play-pause / next / stop / volume) are detected in `src/audio/media-keys.ts` (pure mapping, unit-tested). Mute is also a toggle in Settings → Audio; pickup plays `pickup.wav`.
- **Drop-in asset folder**: `assets-src/{audio,models,ui,maps}` is the single source of truth. `tools/scan-assets.mjs` scans it, copies to `public/assets/{audio,models,ui}` and `public/maps/`, and regenerates `src/assets/manifest.generated.ts` + the `sw.js` precache; the Vite dev plugin (in `vite.config.ts`) re-scans on every change so dropped files are picked up after a reload. BGM resolves `music.mp3 > music.ogg > music.wav > adventure.*`; models resolve by `player./enemy./item.` prefix; maps are packed `.gowmap` archives (`pnpm map:pack <id>` writes them there). `manifest.test.ts` enforces the contract.
- `tools/`: `make-models.mjs` (placeholder `.gltf` into `assets-src/models/`), `export-pyxel.py` (renders `pickup.wav`/`legacy_music.wav` + stems into `assets-src/audio/`, writes `assets-src/pyxel/netinfantry.pyxres`), `scan-assets.mjs` (folder scan → public copy + manifest + precache), `assets.mjs` (orchestrator; calls the env's Python by absolute path, conda is best-effort).
- Known quirk: Babylon 9.40 WebGPU logs `[Frame 0] Destroyed texture used in a submit` warnings at startup (self-suppressing, non-functional; macOS swapchain). WebGL2 fallback is clean.

## M3 ship

- `public/sw.js`: cache-first for `/assets/*` + `/icons/*` (immutable), network-first for navigations, precache list synced with the manifest (`manifest.test.ts` checks it). Registered only in production (`!import.meta.env.DEV`).
- Bundle: only the base glTF 2.0 loader is registered (`RegisterGLTFFileLoader`/`RegisterGLTF2Loader`), not the full `@babylonjs/loaders` barrel — drops OBJ/STL/glTF1 + KTX2/Draco/gaussian-splatting. Remaining cost is Babylon core ≈ 1.6 MB gzip (documented).
- `pnpm deploy` = `wrangler pages deploy dist` (Cloudflare Pages alternative — needs Cloudflare auth, manual step).
- **GitHub Pages (shipped host):** `.github/workflows/deploy.yml` builds with `PAGES_BASE=/Game-Of-War/` and publishes `dist/` via GitHub Actions on push to `main` → `https://mchigm.github.io/Game-Of-War/`. The app is sub-path aware (`import.meta.env.BASE_URL` + scope-relative service worker), so it runs under any base path.

## Pyxel design sandbox

- `pyxel-prototype/` is a Python/Pyxel **design sandbox** (conda env `netinfantry-pyxel`), not part of the TS build. Run it with `conda run -n netinfantry-pyxel python pyxel-prototype/main.py` (window, Q/ESC quits) or `... --smoke` (headless self-test). Design findings port into `src/sim` / `src/render`; the shipped game remains the browser TS build.
- `assets-src/generators/` holds the music generator and `compact_pyxel.py`, which compacts a `.pyxres` by deduping identical sounds (safe, default) and optionally splitting music sounds into reusable phrases (`--split --phrase N`). It aborts cleanly when the unique phrase count exceeds Pyxel's 64-slot sound bank; playback stays bit-identical either way (verified by WAV render diff).
- **Shared tuning link**: `design/tuning.json` is the single source of gameplay constants, read by both `src/sim/world.ts` and the Pyxel sandbox. In the sandbox, press `P` to write the live-tuned values back to it (world units; the sandbox scales by 10 px/unit).

## P5 polish + degrade paths

- **Replication gating**: `src/net/network.ts` reads the Network/Battery APIs (no telemetry — never sent anywhere) and gates replication via `shouldReplicate`; wired into `createPeerBindings` as `guard`.
- **Bandwidth cap**: `ReplicationEngine` takes `maxEntriesPerSync`; capped sends converge across rounds (the `request` message carries the requester's `head`, so the responder sends only the missing tail — or the full log on a fork). Test: `replication.test.ts` "converges under a per-sync bandwidth cap".
- **STUN/TURN**: `src/net/config.ts` — free `stun:stun.cloudflare.com` always on via `rtcConfig`; `turnServers` stays empty unless a free-quota TURN deployment is configured. CGNAT peers that can't hole-punch stay offline/local at zero cost.
- **Auto quality**: frame-time EMA in `main.ts` scales render resolution (`qualityScale` 1 → 0.5) when slow and recovers when fast.
- **Music player**: a floating HUD widget (top-right) plays a session-only playlist — play/pause, prev/next, seek, shuffle, repeat (off→all→one), music-only volume, track list. The "Add…" button (or drag-and-drop an MP3/WAV/OGG) adds a local file; the keyboard's **media keys** (previous / play-pause / next / stop / volume up-down / mute) drive transport and volume (`src/audio/media-keys.ts`); mute is also a toggle in Settings → Audio. Files are decoded locally via Web Audio, never uploaded, session-only (reload restores the built-in playlist). MediaSession mirrors metadata/playback state to the OS lock screen. MP3 is the safest format (Safari cannot decode OGG).
- **Integrated menu (IM)**: press `I` to expand the top pane — **the game keeps running** (walk with the menu open; ←/→ arrows switch tabs, so the view controls suspend while it's open). Pane layout is table-style — tabs across the top (header row), the ten fixed functions down the left (header column), tab content in the body (`src/menu/im.ts`; `ImTab.render` builds content). Opening always lands on the configured **default tab** (Settings → Menu, default `home`). Settings is grouped into categories (Multiplayer, Controls, Keybinds, Menu, Audio, View, **Debug** — "Show collision boxes" (also the `#hitbox` Text command) draws wireframes for players and enemies: the whole-body collision box plus the per-part hitboxes (oriented `DebugBox` wireframes) —, + reserved Graphics/Sound/Network/Accessibility/About + **Reset**) with a **scroll-spy category nav** on the right — the current section is highlighted while scrolling and clicking a nav item jumps to it. Reset restores every persisted setting to defaults; the **HUD key hint** (top-left) renders the live keybindings, so it updates as soon as a key is rebound. The always-on top-right bar keeps **Export/Import save** and **Quit game** (z-indexed above the pane). Mods may add tabs, behaviour packs tune functions per tab — unimplemented functions are "reserved" with tracking issues on GitHub.
- **Diagnostics**: press `F1` for a local overlay (backend, GPU adapter, fps, quality, mode, peers, identity, "no telemetry").
- **Mobile**: `index.html` media query — larger touch buttons, safe-area insets, `touch-action: none` on the canvas.
