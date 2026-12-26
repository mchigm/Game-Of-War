# Authoring assets — drop-in contract

The engine reads everything from `src/assets/manifest.ts`, which derives from the
generated catalog `src/assets/manifest.generated.ts` — produced by scanning the
single drop-in asset folder:

```
assets-src/
  audio/    ← BGM/SFX (music.*, pickup.*, adventure.mp3, legacy stems, …)
  models/   ← player/enemy/item .gltf or .glb
  ui/       ← PNG atlases (hud-atlas.png) + item art (see below)
  maps/     ← packed .gowmap archives (map:pack writes them here)
  pyxel/    ← editable .pyxres resources (Pyxel editor + the design sandbox)
```

## Item art (`assets-src/ui/`)

Inventory tiles resolve two per-item assets by name (no code change needed):

| File | Used for |
|---|---|
| `<id>.shape.svg` | Single-colour 2-D **side-view silhouette** (points right, like a rifle profile). Rendered as a tinted shadow via CSS `mask-image`, so only the alpha matters. |
| `<id>.icon.svg` | **Full-colour icon** badge shown over the silhouette. |

Example: `assets-src/ui/ak47.shape.svg` + `ak47.icon.svg` (hand-drawn originals,
CC0). Drop replacements in and run `pnpm assets` / restart `pnpm dev`; the scanner
copies them to `public/assets/ui`, lists them in the manifest and precaches them.
Runtime art overrides for mods: `registerItemArt` in `src/inventory/art.ts`.

Drop a file in, run `pnpm assets` (or restart `pnpm dev` — the Vite plugin
re-scans on every change and reloads), and the scanner copies it to
`public/assets/`, regenerates the manifest and the service-worker precache.
`manifest.test.ts` fails if a referenced file is missing, so the contract is
enforced.

## Opening the editors

| Editor | Command / how to open |
|---|---|
| **Built-in model editor** (offline `.glb` tuning) | `pnpm model:edit` (or `./tools/model-edit.sh`) — starts the dev server if needed, then opens `http://127.0.0.1:5173/model-editor.html`. Load a `.glb`, click a mesh to tune its transform + colour, then Export `.glb` (all local) |
| **Built-in map editor** (offline `.gowmap` tuning) | `pnpm dev` → `http://127.0.0.1:5173/map-editor.html`. Open/edit/export `.gowmap`, or **Import .ldtk** |
| **LDtk web fork ("GameTools")** | `pnpm map:edit-page` (or `./tools/map-edit.sh`) — serves the fork on `http://127.0.0.1:6176/` once built; falls back to the `.gowmap` editor while the fork is still in spike (see `tools/ldtk-web/SPIKE.md`) |
| **Pyxel editor** (pixel art + chiptune) | `pnpm pyxel:edit` (or `./tools/pyxel-edit.sh`) — opens `assets-src/pyxel/netinfantry.pyxres` (draw in the Image bank, compose Sounds/Music, Ctrl+S to save, Esc to exit) |
| **PlayCanvas Editor** (browser 3D modelling) | https://playcanvas.com → free account → New Project → open Editor → import/author, then **Export → glTF (.glb)** |
| **Blender** (offline 3D modelling) | blender.org → model + UV-unwrap → **File → Export → glTF 2.0 (.glb)** with animations/materials |
| **DAW** (music editing) | REAPER/Logic/GarageBand/LMMS/FL Studio — import the WAV stems (below) |

> **Troubleshooting the editor openers.** `model-edit.sh` and `map-edit.sh` reuse a
> running dev server, or start one in the background (retrying once) and open the
> editor URL. `model-edit.sh` starts the Vite dev server; `map-edit.sh` now builds
> and serves the LDtk web fork. If the first start crashes with
> `ETIMEDOUT: connection timed out, read`, the project is on a network or
> iCloud-synced disk that the tool can't read reliably — move it to a local folder
> (e.g. `~/Projects`) and retry; the scripts detect this and print the same hint.

## 3D models (`assets-src/models/<kind>.gltf` / `.glb`)

| Entity | Manifest key | File |
|---|---|---|
| player | `player` | `player.gltf` |
| enemy | `enemy` | `enemy.gltf` |
| item | `item` | `item.gltf` |

- Author in **Blender** (free, offline) or **PlayCanvas Editor** / **Babylon Editor**.
  Export **glTF 2.0** (`.glb` preferred; `.gltf` with embedded buffer also works).
  **Do not use Draco/KTX2/meshopt compression** — the runtime registers only the base
  glTF 2.0 loader to keep the bundle small. If you export a `.glb`, update
  `MODEL_ASSETS[kind].file` in `src/assets/manifest.ts` to match the filename.
- Model at **natural size** (unit cube ≈ 1 world unit); the engine scales entities
  (`SCALE` in `src/main.ts`).
- Origin at the model's feet (so yaw/scale behave); Y-up; +Z forward to match the sim.
- Animations: any glTF animation is auto-played looped on load. Add names to
  `MODEL_ASSETS[kind].animations` as you add them (walk/idle switching is a follow-up).
- To swap in yours: overwrite `assets-src/models/<kind>.glb` → `pnpm assets`. The
  scanner resolves each entity by filename prefix (`player.*`, `enemy.*`, `item.*`),
  so no manifest edits are needed.

## Textures

- For **128–512-colour** painted textures, author PNG/WebP in **Krita/GIMP** (or the
  model editor's material tools). Reference them from the `.glb` material.
- For **16-colour pixel art** (HUD icons, decals, sprites), draw in the **Pyxel editor**
  (`pyxel edit assets-src/pyxel/netinfantry.pyxres`) → `pnpm assets` exports the image
  bank to `assets-src/ui/hud-atlas.png`.

## Music & SFX (`assets-src/audio/`)

| Manifest key | File (current) | Source |
|---|---|---|
| `music` | `adventure.mp3` | "Adventure Theme" (SuperHero loop) by Sara, **CC0** (public domain) via OpenGameArt |
| `pickup` | `pickup.wav` | Pyxel-rendered chiptune (via `pnpm assets`) |

The shipped BGM is a **CC0** track so it can be used/redistributed freely (no
attribution required, though crediting is polite). A Pyxel-rendered chiptune loop
(`legacy_music.wav`, with `legacy_music_bass.wav` / `legacy_music_melody.wav`
stems) is also in `assets-src/audio/` as an alternative.

**BGM auto-pick (drop-in contract)**: the scanner resolves the BGM as the first
existing file of `music.mp3` → `music.ogg` → `music.wav` → `adventure.mp3` →
`adventure.ogg` → `adventure.wav`. So dropping your own `music.mp3` (or renaming
your track to `music.*`) into `assets-src/audio/` swaps the BGM — no code edits.
The SFX resolves `pickup.wav` → `pickup.mp3` → `pickup.ogg`.

Formats: MP3 is the safe universal choice (`decodeAudioData` in Chrome/Firefox/**Safari**);
Safari cannot decode Ogg Vorbis/Opus. If you replace the track, export MP3 (or WAV).

Workflow for your own music: compose in Pyxel (save the `.pyxres` in
`assets-src/pyxel/`) → `pnpm assets` renders `legacy_music.wav` + stems → import
stems into a **DAW**, edit/mix/master, export MP3 → drop it into
`assets-src/audio/` as `music.mp3`. (Or press `O` / drag-and-drop an MP3 in-game
to audition a track without touching the shipped assets.)

The engine decodes WAV/OGG/MP3 via Web Audio; audio unlocks on the first user
gesture (autoplay policy). To play an audio file inside the **Pyxel sandbox** instead:
`pyxel.sounds[n].pcm("assets-src/audio/adventure.mp3")`.

## Regenerate

```bash
pnpm assets    # models + Pyxel art/audio/stems, then scan: copy to public/assets/,
               # regenerate the manifest + service-worker precache (conda best-effort)
```

The generated files are committed, so `pnpm build`/deploy never needs the conda env.
In `pnpm dev`, the Vite plugin re-scans `assets-src/` on every change — drop a file
in and reload the page, no `pnpm assets` needed (`.pyxres` → WAV rendering still
runs only via `pnpm assets`).

## Maps (`.gowmap`)

- **Demo map** (`pnpm map:demo`): `design/maps/demo/` is the feature showcase — it
  must demonstrate *every* implemented map feature (all four tile kinds, per-slot
  player spawns, enemy/item spawns, cellSize, seed, the full manifest surface,
  `generation.txt`). It is authored in `tools/make-demo-map.mjs` (ASCII rows +
  validated spawn cells); `src/sim/demo.test.ts` enforces coverage and fails when
  the map falls behind — when you add a map feature, extend both, then
  `pnpm map:demo`. Play it with `?map=demo`.

A map is authored as a folder under `design/maps/<id>/` with three files, then packed:

| File | Purpose |
|---|---|
| `manifest.json` | `{ format: "gowmap", version: 1, id, name, generation: {…, slices}, packs: {…}, settings: { camera: { firstPersonOnly } } }` |
| `map.json` | the map grid — `{ id, name, width, height, cellSize, seed, tiles: "<hex chars>", spawns }` |
| `generation.txt` | (optional) human-readable generation settings |

- **Map settings** (`manifest.settings.camera.firstPersonOnly`): when `true` the map
  starts in first person and the `V` camera toggle is ignored (the HUD shows
  "map-locked"). The sample map enables it; the demo map declares it `false`.

- `tiles` is a compact hex string, row-major, one char per cell; tile ids `0` floor,
  `1` wall, `2` cover, `3` water (0–f reserved for future tile kinds).
- `spawns` holds world-space `[x, z]` start points: `players` (indexed by slot), `enemies`, `items`.
- `pnpm map:pack <id>` validates and zips the folder to `assets-src/maps/<id>.gowmap`,
  then syncs it to `public/maps/<id>.gowmap` via the asset scanner (the same drop-in
  path as audio/models/ui — the dev plugin also picks up dropped `.gowmap` files).
  Dimensions are capped at 32768²; each entry must stay ≤ 0.5 GB.

### Editing in the Pyxel sandbox

`pnpm map:edit <id>` (or `python pyxel-prototype/main.py <id>`) opens a 2D editor:
pan a 256×256 window over the map, `[`/`]` change Z-slice, `0`–`3` pick a tile,
left/right-click paint/erase, `P` saves back to `map.json`. `--play` tests movement
with the same collision the game uses; `--smoke` is a headless self-test. Then
`pnpm map:pack <id>` rebuilds the `.gowmap`.

### Editing in the browser

`pnpm dev` → open `http://127.0.0.1:5173/map-editor.html`. Open a `.gowmap` (or
"Load sample"), paint with the **brush/eraser/eyedropper** tools (drag left), pan
(drag right), zoom (wheel), pick tiles (`0`–`3` or the swatches), then **Export
`.gowmap`**. The editor is driven by a headless `MapDocument` core
(`src/mapeditor/document.ts`) + a tool registry (`src/mapeditor/tools.ts`), so new
tools/tiles and MCP/ACP adapters can plug in without touching the render loop.

### Importing from LDtk

The editor's **Import .ldtk** button (and the pure `loadLdtkMap` in
`src/sim/ldtk.ts`) converts an LDtk project JSON into a `MapDef` + manifest, so a
mature desktop editor (LDtk, MIT) can author maps and `.gowmap` stays canonical.
Mapping:

- Tiles come from an IntGrid layer named `tiles` (override `opts.layer`). LDtk
  reserves IntGrid value `0` for "empty"; the default table maps `0=floor`,
  `1=wall`, `2=cover`, `3=water`, and `opts.valueMap` can shift/extend it.
- Entities are read through `__grid` (cell coords, never `px`), with
  `PlayerSpawn`/`EnemySpawn`/`ItemSpawn` → `players`/`enemies`/`items`
  (override `opts.entityMap`). Players are ordered row-major then by stable
  `iid`, so slots 0..N are deterministic.
- Level custom fields `firstPersonOnly` (bool) and `seed` (int) become
  `manifest.settings.camera.firstPersonOnly` and `manifest.generation.seed`.
- The importer is DOM-free and **not imported by the game or worker entry
  points**, so `.ldtk` stays an authoring-time format (see `src/sim/ldtk.test.ts`
  for the checked-in fixture test).

Full plan: `docs/plans/full-game-map.md`.
