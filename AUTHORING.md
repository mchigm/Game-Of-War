# Authoring assets — drop-in contract

The engine reads everything from `src/assets/manifest.ts` (`MODEL_ASSETS`,
`AUDIO_ASSETS`) and looks for files under `public/assets/`. Author the source in
`assets-src/` (or external tools), run `pnpm assets`, and the files land where the
manifest expects them. The `manifest.test.ts` test fails if a referenced file is
missing, so the contract is enforced.

## Opening the editors

| Editor | Command / how to open |
|---|---|
| **Built-in model editor** (offline `.glb` tuning) | `pnpm dev` → open `http://127.0.0.1:5173/model-editor.html` — load a `.glb`, click a mesh to tune its transform + colour, then Export `.glb` (all local) |
| **Pyxel editor** (pixel art + chiptune) | `pnpm pyxel:edit` — opens `assets-src/pyxel/netinfantry.pyxres` (draw in the Image bank, compose Sounds/Music, Ctrl+S to save, Esc to exit) |
| **PlayCanvas Editor** (browser 3D modelling) | https://playcanvas.com → free account → New Project → open Editor → import/author, then **Export → glTF (.glb)** |
| **Blender** (offline 3D modelling) | blender.org → model + UV-unwrap → **File → Export → glTF 2.0 (.glb)** with animations/materials |
| **DAW** (music editing) | REAPER/Logic/GarageBand/LMMS/FL Studio — import the WAV stems (below) |

## 3D models (`public/assets/models/<kind>.gltf` / `.glb`)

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
- To swap in yours: overwrite `assets-src/models/<kind>.glb` → `pnpm assets` (or drop
  directly into `public/assets/models/`).

## Textures

- For **128–512-colour** painted textures, author PNG/WebP in **Krita/GIMP** (or the
  model editor's material tools). Reference them from the `.glb` material.
- For **16-colour pixel art** (HUD icons, decals, sprites), draw in the **Pyxel editor**
  (`pyxel edit assets-src/pyxel/netinfantry.pyxres`) → `pnpm assets` exports the image
  bank to `public/assets/ui/hud-atlas.png`.

## Music & SFX (`public/assets/audio/`)

| Manifest key | File (current) | Source |
|---|---|---|
| `music` | `adventure.mp3` | "Adventure Theme" (SuperHero loop) by Sara, **CC0** (public domain) via OpenGameArt |
| `pickup` | `pickup.wav` | Pyxel-rendered chiptune (via `pnpm assets`) |

The shipped BGM is a **CC0** track so it can be used/redistributed freely (no
attribution required, though crediting is polite). A Pyxel-rendered chiptune loop
(`music.wav`) is also in `public/assets/audio/` as an alternative — point
`AUDIO_ASSETS.music.file` at whichever you prefer.

Formats: MP3 is the safe universal choice (`decodeAudioData` in Chrome/Firefox/**Safari**);
Safari cannot decode Ogg Vorbis/Opus. If you replace the track, export MP3 (or WAV).

Workflow for your own music: compose in Pyxel → `pnpm assets` renders `music.wav` +
stems `music_bass.wav` / `music_melody.wav` → import stems into a **DAW**, edit/mix/master,
export MP3 → drop into `public/assets/audio/` and set `AUDIO_ASSETS.music.file`.

The engine decodes WAV/OGG/MP3 via Web Audio; audio unlocks on the first user
gesture (autoplay policy). To play an audio file inside the **Pyxel sandbox** instead:
`pyxel.sounds[n].pcm("public/assets/audio/adventure.mp3")`.

## Regenerate

```bash
pnpm assets    # models + Pyxel art/audio/stems (uses conda env netinfantry-pyxel)
```

The generated files are committed, so `pnpm build`/deploy never needs the conda env.

## Maps (`.gowmap`)

A map is authored as a folder under `design/maps/<id>/` with three files, then packed:

| File | Purpose |
|---|---|
| `manifest.json` | `{ format: "gowmap", version: 1, id, name, generation: {…, slices}, packs: {…} }` |
| `map.json` | the map grid — `{ id, name, width, height, cellSize, seed, tiles: "<hex chars>", spawns }` |
| `generation.txt` | (optional) human-readable generation settings |

- `tiles` is a compact hex string, row-major, one char per cell; tile ids `0` floor,
  `1` wall, `2` cover, `3` water (0–f reserved for future tile kinds).
- `spawns` holds world-space `[x, z]` start points: `players` (indexed by slot), `enemies`, `items`.
- `pnpm map:pack <id>` validates and zips the folder to `public/maps/<id>.gowmap`
  (runtime reads it via `src/sim/gowmap.ts`). Dimensions are capped at 32768²; each
  entry must stay ≤ 0.5 GB.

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

Full plan: `docs/plans/full-game-map.md`.
