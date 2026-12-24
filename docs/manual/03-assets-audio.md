# 03 — Assets & audio

Everything the engine loads is declared in **`src/assets/manifest.ts`**
(`MODEL_ASSETS`, `AUDIO_ASSETS`, `MODEL_BASE_URL`, `AUDIO_BASE_URL`). Author the
source in `assets-src/` (or external tools), run `pnpm assets`, and the files land
under `public/assets/`. `manifest.test.ts` fails if a referenced file is missing.

## Models (`public/assets/models/*.gltf` / `.glb`)

| Entity | Manifest key | File |
|---|---|---|
| player | `player` | `player.gltf` |
| enemy | `enemy` | `enemy.gltf` |
| item | `item` | `item.gltf` |

- Author in **Blender** (free, offline) or **PlayCanvas Editor**. Export **glTF 2.0**
  (`.glb` preferred). **Do not use Draco/KTX2/meshopt compression** — the runtime registers
  only the base glTF 2.0 loader to keep the bundle small.
- Model at natural size (unit cube ≈ 1 world unit); the engine scales via `SCALE` in `main.ts`.
- Origin at the feet, Y-up, +Z forward. Any glTF animation is auto-played looped; add names
  to `MODEL_ASSETS[kind].animations` as you rig walk/idle cycles.
- To swap in: overwrite `assets-src/models/<kind>.glb` → `pnpm assets` (or drop into
  `public/assets/models/` and update the manifest `file`).

## Textures

- **128–512-colour** painted textures: Krita/GIMP → PNG/WebP, referenced from the `.glb`.
- **16-colour pixel art** (HUD icons, decals, sprites): draw in the Pyxel editor
  (`pnpm pyxel:edit` or `./tools/pyxel-edit.sh`) → `pnpm assets` exports the image bank to `public/assets/ui/hud-atlas.png`.

## Audio (`public/assets/audio/`)

| Manifest key | File | Source |
|---|---|---|
| `music` | `adventure.mp3` | "Adventure Theme" (SuperHero loop) by Sara — **CC0**, via OpenGameArt |
| `pickup` | `pickup.wav` | Pyxel-rendered chiptune (`pnpm assets`) |

- `src/audio/audio.ts` (`AudioManager`) decodes WAV/OGG/MP3 via Web Audio; looped music,
  one-shot SFX, volume/mute, **unlocked on the first user gesture** (autoplay policy).
- The shipped BGM is CC0 (public domain) so it can be redistributed freely; a Pyxel
  chiptune alternative (`music.wav`) is also present. **MP3 is the safe format** — Safari's
  `decodeAudioData` cannot decode Ogg Vorbis/Opus.
- For your own music: compose in Pyxel → `pnpm assets` renders stems → DAW → export MP3 →
  drop in and set `AUDIO_ASSETS.music.file`. To play an audio file in the Pyxel sandbox:
  `pyxel.sounds[n].pcm("public/assets/audio/adventure.mp3")`.

## Tools

| Script | What it does |
|---|---|
| `tools/make-models.mjs` | generates the placeholder `.gltf` (two-cube player, enemy, item) |
| `tools/export-pyxel.py` | renders Pyxel chiptune → WAV (+ stems), writes `.pyxres`, exports the image bank → PNG |
| `tools/assets.mjs` | orchestrator for `pnpm assets` (models + Pyxel; conda is best-effort) |
| `tools/pyxel-edit.sh` | opens the Pyxel editor on `assets-src/pyxel/netinfantry.pyxres` (locates the env's `pyxel` binary, falls back to `conda run`) |

## Pyxel design sandbox (`pyxel-prototype/`)

A 2D Python prototype for tuning game *feel* (not the shipped game).

- Run: `conda run -n netinfantry-pyxel python pyxel-prototype/main.py` (window) or `--smoke` (headless).
- **BGM**: the sandbox loops the CC0 track `public/assets/audio/adventure.mp3` at startup
  via `pyxel.sounds[7].pcm(...)`; `M` toggles it. (Pyxel's `pcm()` plays an external WAV/OGG/MP3
  at runtime — it is *not* embedded into the `.pyxres` on save.)
- **Shared tuning link**: `design/tuning.json` is the single source of gameplay constants,
  read by both `src/sim/world.ts` and the sandbox (the sandbox scales by `SCALE = 10` px
  per world-unit). Tune live (`[ ]` speed, `, .` pickup, `R T` enemy, `U` reset), press **`P`**
  to write the values back to `tuning.json` — the engine picks them up on the next
  `pnpm dev` reload / build.

## Model editor (`model-editor.html` + `src/editor/main.ts`)

Offline dev tool for tuning `.glb` files directly (no account, no server):

- Open a `.glb`/`.gltf` from disk (or "Load sample"), orbit/zoom/pan, click a mesh to select,
  tune position/rotation/scale + material colour, then **Export `.glb`** (via `GLTF2Export`;
  helper objects excluded via `shouldExportNode`).
- Served by `pnpm dev` at `/model-editor.html`; also built into `dist/`.
