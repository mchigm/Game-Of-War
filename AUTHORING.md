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

| Manifest key | File (current) |
|---|---|
| `music` | `music.wav` |
| `pickup` | `pickup.wav` |

Workflow: compose in Pyxel → `pnpm assets` renders `music.wav` plus per-channel
stems `music_bass.wav` / `music_melody.wav` → import stems into a **DAW**
(REAPER/Logic/GarageBand/LMMS/FL Studio), edit/mix/master → export **OGG**
(`music.ogg`) → drop it into `public/assets/audio/` and set
`AUDIO_ASSETS.music.file = "music.ogg"` (or overwrite `music.wav`).

The engine decodes WAV/OGG/MP3 via Web Audio; audio unlocks on the first user
gesture (autoplay policy).

## Regenerate

```bash
pnpm assets    # models + Pyxel art/audio/stems (uses conda env netinfantry-pyxel)
```

The generated files are committed, so `pnpm build`/deploy never needs the conda env.
