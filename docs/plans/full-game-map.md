# Plan: full game map (`.gowmap`) + decentralized multiplayer

Scope: replace the flat random arena with a data-driven, layered, chunked world
map (a "large world arena"), add a Pyxel 2D authoring loop + a browser map editor,
and make multiplayer resilient to an idle host (every peer a "microserver").

Status: **plan (not implemented).** Captured here together with the author's input
so it can be picked up by a build agent.

---

## Your input (decisions — locked)

- **Default map**: `1024 × 1024 × 5` cells (X × Y top-view grid × Z slices), 1 m/cell.
- **Max base map**: `32768 × 32768 × 1024` — sparse only, never materialized dense,
  **no dense tests**. Extending beyond this by combining multiple maps is a
  **reserved mod feature only** (map editor flag/metadata), not implemented and not tested.
- **Chunk (3D, dynamic)**: default `16 × 16 × 1`, max `64 × 64 × 5`; declared per map
  (`chunkSize {x,y,z}`), grid = `ceil(dim / chunkSize)`.
- **Per-file cap**: each compressed entry inside `.gowmap` must be ≤ 0.5 GB
  (enforced in packer, loader validator, and tests). Real chunks are tiny
  (`16×16×1` = 256 B raw; `64×64×5` = 20 KB raw).
- **Pyxel is 2D**: it edits one Z-slice at a time in top view (X/Y), through a
  256×256-cell window. Preferred storage stays chunk-aligned with a window→chunk
  diff write-back (32×32 in-memory dirty pages) instead of an on-disk
  `levels/…/32×32 slices` folder.
- **Reserved packs** (Minecraft-inspired): **model pack** (extra settings/variables),
  **resource pack** (extra textures), **behavior pack** (extra behaviour settings, e.g.
  explosion radius). Plus the three authoring "stages": Pyxel `.pyxres` + `generation.txt` +
  `design.json`.
- **Map editor**: keep it simple + flexible/extensible (tool registry + headless core);
  reserve plugin/mod/API ports (MCP/ACP as future adapters, not servers).
- **Multiplayer — decentralized**: implement **both** Step 1 (replicated state +
  automatic promotion, host-as-guest) and Step 2 (full lockstep mesh, leaderless,
  torrent-like state seeding). Idle host must not affect other active players.
- **V1 map features**: wall/obstacle collision, spawn points (players/enemies/items),
  cover/terrain types, minimap + HUD map name.
- **Authoring in three parts**: (1) `.gowmap` container format; (2) Pyxel preview +
  fine-tune terrain generation/structure/level settings (supportive `design.json` +
  `generation.txt`); (3) browser map editor for level fine-tune, mechanics, environment,
  and reserved extensibility.

---

## Current state (verified)

- `src/sim/world.ts`: flat ±24 m square arena (`BOUNDS = 24`), no walls/terrain/collision;
  players spawn spread along X; enemies/items spawn/respawn at random RNG positions.
- `src/render/babylon-scene.ts`: WebGL2 default (WebGPU opt-in `?webgpu=1`), one 400×400
  ground plane, entities as boxes/glTF models; no map geometry.
- `design/tuning.json`: shared constants read by TS engine and the Pyxel sandbox —
  the pattern to reuse for map/design data.
- `pyxel-prototype/main.py`: 2D ±112 px arena (no map), live-tuning, `P` writes tuning.
- Networking: host-authoritative star (Trystero); host elected = smallest peer id;
  host migration re-inits a fresh world (MVP, no state handoff); clients render host
  snapshots; no heartbeat/liveness beyond WebRTC disconnect.

---

## `.gowmap` format

ZIP archive (like Minecraft's `.mcworld`), opened via `fflate` (browser/worker/Node)
and Python's `zipfile` (sandbox).

```
manifest.json     format/version, id, name, author,
                  dimensions { x, y, z }, cellSize, seed, tileBits (8 now / 16 reserved),
                  chunkSize { x, y, z },
                  packs { modelpacks: [], resourcepacks: [], behaviorpacks: [] },
                  apiVersion, capabilities, extensions { }, stages { pyxel, txt, json },
                  tileTableVersion, limits { maxFileBytes }
design.json       tile definitions (id → texture id, collision, movement cost, height),
                  spawns (players by slot / enemies / items), environment (waterLevel,
                  weather, trees, biome), objects/structure placements, mechanics
generation.txt    human-editable generation params (seed, noise scales/octaves,
                  thresholds, forest/water/structure density …) — shared TS ↔ Python
chunks/           SPARSE baked/edited chunks:  z<N>/<cx>_<cy>.bin  (tile-id grid,
                  row-major, cx·cy·cz cells)
packs/            reserved placeholders: modelpacks/ resourcepacks/ behaviorpacks/
thumbnail.png     optional preview
```

- **Sparse + procedural**: only edited chunks are stored; unedited chunks are generated
  deterministically on demand by the shared TS/Python generator (integer hash/value noise
  so there is no cross-language float drift). `pnpm map:pack` can optionally bake chunks.
- **Tile definitions are data**, not a hardcoded enum — new/custom tiles and collision
  entities later become data (tile table), not code.
- **Validation**: dimensions/chunkSize/limits respected, per-file cap enforced, pack
  references resolve, spawns on walkable cells, tile ids within `tileBits`.

## Coordinate mapping

`.gowmap` top-view grid uses X/Y; slice index Z is depth/vertical. Engine maps:
grid (X,Y) → world (X, Z), slice Z → elevation/world Y. Documented once; the sim keeps
its existing `x,z` horizontal / `y` up convention internally.

---

## Simulation changes (`src/sim`)

- New `src/sim/map.ts` + `src/sim/gowmap.ts` (pure, no DOM, Node/Vitest-testable):
  parse/validate, `blockedAt`, `moveCostAt`, `resolveMove` (axis-separated slide),
  `spawnPoints`, `mapHash`, `minimapTiles`.
- `World` accepts a `MapDef` (default = bundled arena); bounds from map; player slots
  spawn at `spawns.players[slot]`; enemies/items at authored points; collision in
  `movePlayer`/enemy `wander`; pickups spawn/respawn only on walkable cells via seeded RNG.
- `InitMessage` carries map data + `mapHash`; `EntitySnapshot`/wire protocol unchanged
  (map is static, not entities).
- Determinism: map static + seeded RNG; tests cover parse/validate/collision/spawns/hash.

## Rendering (`src/render`)

- `Renderer.setMap(map)`. Ground = **chunk-streamed tilemap** (per-chunk meshes/textures
  around the player, nearest sampling → crisp pixel terrain, cull/fog by distance, cache
  near chunks). A 32768² texture is impossible (WebGL 16k limit) → chunk streaming is
  mandatory and scales from the default arena up to big city maps.
- Walls/cover as **thin instances** (thousands in one draw call); terrain materials per
  tile definition; camera/far-plane adjusted.
- **Minimap**: 2D canvas overlay from `minimapTiles` + player dots; HUD shows map name;
  `I` diagnostics shows map id + hash.

## Pyxel authoring (2D)

- `pyxel-prototype/` loads `design/maps/<id>/design.json` + `generation.txt`; a Python
  `MapModel` exposes a **256×256-cell window** (Pyxel tilemap bank) over the chunk store +
  generator; keys pan the window, `Z+/Z-` change slice; brush tiles (tile id → image-bank
  tile via the tile table), place spawns/objects.
- Save writes only changed cells back to sparse chunks (32×32 in-memory dirty pages);
  `P` writes generation params/design back to `generation.txt`/`design.json` (like `tuning.json`);
  export packs `.gowmap` via `zipfile`.
- **Textures**: extend `tools/export-pyxel.py` to export named image banks →
  `public/assets/textures/`; `.gowmap`/manifest bind texture ids to models; the model
  editor / a mapping step assigns atlas textures to model materials (draw in Pyxel →
  `pnpm assets` → bind to model). Full UV/material UI later.

## Browser map editor

- `map-editor.html` + `src/mapeditor/` (like `model-editor.html`). V1 tools: brush, rect,
  fill, eraser, eyedropper, spawn/object placer, slice + chunk navigation, environment
  sliders (water level/weather/trees/biome), validate, import/export `.gowmap`, minimap.
- **Headless `MapDocument` core** (pure open/edit/save/validate) + `MapEditorTool`
  interface `{ id, name, onPointerDown/Move/Up, draw }` + plugin registry. Manifest keeps
  `apiVersion`, `capabilities`, `extensions`, `plugins`. Custom tiles/entities, packs, and
  MCP/ACP adapters wrap `MapDocument` later — no servers in the shipped PWA.

---

## Decentralized multiplayer (idle-host fix)

### Step 1 — replicated state + automatic promotion (ship first)

- Every peer stores the latest authoritative state; **inputs broadcast to all peers**.
- Heartbeat/`lastHeard` + `visibilitychange`; if coordinator silent ~2 s, all responsive
  peers compute the same next leader (smallest responsive peer id) and promote **from the
  stored state** (not a fresh world).
- Old coordinator demotes to guest on wake (epoch/host-id in messages) — "host as guest".
- Late joiners seed state from **any** peer with a recent snapshot (torrent-like).
- Needs `World.serializeState/deserializeState` (entities, scores, AI state, RNG state,
  tick) — also fixes "host migration resets the world".

### Step 2 — full lockstep mesh (leaderless)

- No leader: every peer runs the deterministic `World` from tick-indexed inputs broadcast
  to all (`tick + D` buffer, D = 4 ticks ≈ 133 ms); a missing/idle peer's input is neutral
  → **never blocks anyone**.
- Deterministic math: replace `Math.sin/cos` in sim with a shared integer LUT/fixed-point;
  quantized inputs.
- Periodic quantized-state checksum; mismatch → resync from a peer whose hash matches the
  majority (or lowest peer id).
- Same state serialization powers join/reconnect seeding; `mapHash` validated in handshake.
- Tests: in-memory N-peer harness with latency/drop/idle proving convergence, no stall,
  promotion/handoff, determinism.

`AGENTS.md` P2 notes ("host-authoritative star") get updated as these land.

---

## Milestones (build order)

1. **Map core**: `.gowmap` schema (tile table, sparse 64/16 chunks, slices), deterministic
   generator spec, loader/validator/hash, sim collision/spawns, tests (flat fixture keeps
   old tests green).
2. **Renderer**: chunk-streamed tile ground + instanced walls/cover, minimap, HUD/diag map
   name + hash.
3. **Pyxel**: 2D slice/window editing, generation preview/tuning, `pnpm map:pack`, `.gowmap`
   export, image-bank texture export.
4. **Browser map editor**: tool-registry editor + `MapDocument` core + reserved
   packs/extensions/plugins.
5. **Networking**: Step 1 (replicated state/heartbeat/promotion/state handoff/map hash) →
   Step 2 (lockstep mesh + checksum/resync).
6. **Docs**: `AUTHORING.md` (map + texture workflow), manual 02/03 + map chapter,
   README/AGENTS updates (pre-commit manual-freshness hook).

## Defaults (change in manifest if desired)

- default arena `1024 × 1024 × 5` @ 1 m, chunk `16 × 16 × 1`, max `32768 × 32768 × 1024`,
  max chunk `64 × 64 × 5`, per-file cap 0.5 GB, input delay 4 ticks (~133 ms),
  host-silence timeout 2 s.

## Risks / notes

- Dense max-size maps are impossible to store/render → sparse chunks + procedural
  generation + chunk-streamed rendering are mandatory (already the design).
- Large city maps stress 3D rendering — deferred (streaming/LOD/fog), a future issue.
- Lockstep requires cross-browser deterministic math — mitigated by integer/noise LUT,
  quantized inputs, checksum resync.
- Pyxel remains 16-colour/256×256-window — its role is 2D map/texture authoring + tuning.
- Packs/mods/multi-map combine are reserved fields only in v1 (no runtime, no tests).

## Verification commands

`pnpm typecheck` · `pnpm test` (incl. `map.test.ts`, `world.test.ts`, multi-peer harness) ·
`pnpm build` · `pnpm dev` (browser smoke: render map, minimap, HUD name, `I` diag) ·
`conda run -n netinfantry-pyxel python pyxel-prototype/main.py --smoke`
