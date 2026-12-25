# 03 — Assets & audio

Everything the engine loads is declared in **`src/assets/manifest.ts`**, which derives
from the generated catalog `src/assets/manifest.generated.ts` — produced by scanning the
single drop-in folder `assets-src/{audio,models,ui}` (tools/scan-assets.mjs). Drop a file
in, run `pnpm assets` (or restart `pnpm dev` — the Vite plugin re-scans on change), and
the file lands under `public/assets/` with the manifest + service-worker precache updated
automatically. `manifest.test.ts` fails if a referenced file is missing.

## Models (`assets-src/models/*.gltf` / `.glb`)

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
- To swap in: overwrite `assets-src/models/<kind>.glb` → `pnpm assets`. The scanner
  resolves each entity by filename prefix (`player.*`, `enemy.*`, `item.*`), so no
  manifest edits are needed.

## Textures

- **128–512-colour** painted textures: Krita/GIMP → PNG/WebP, referenced from the `.glb`.
- **16-colour pixel art** (HUD icons, decals, sprites): draw in the Pyxel editor
  (`pnpm pyxel:edit` or `./tools/pyxel-edit.sh`) → `pnpm assets` exports the image bank to `assets-src/ui/hud-atlas.png`.

## Audio (`assets-src/audio/`)

| Manifest key | File | Source |
|---|---|---|
| `music` | `adventure.mp3` | "Adventure Theme" (SuperHero loop) by Sara — **CC0**, via OpenGameArt |
| `pickup` | `pickup.wav` | Pyxel-rendered chiptune (`pnpm assets`) |

- `src/audio/audio.ts` (`AudioManager`) decodes WAV/OGG/MP3 via Web Audio; a **music
  player** (play/pause, prev/next, seek, shuffle, repeat, music-only volume) over a
  **session-only playlist** seeded with the built-in tracks, plus one-shot SFX and
  master mute — **unlocked on the first user gesture** (autoplay policy).
- The built-in playlist (`src/audio/playlist.ts`) is the CC0 "Adventure Theme" and the
  Pyxel-rendered "Legacy Chiptune" (`legacy_music.wav`; its `_bass`/`_melody` files are
  stems, not separate tracks). Track math lives in the pure `src/audio/queue.ts`
  (next/prev/shuffle/repeat — unit-tested); the HUD widget is `src/audio/player-ui.ts`.
- **Player controls**: the floating widget (top-right) has play/pause, prev/next, a
  seek bar, shuffle + repeat (off → all → one), a music-only volume slider, and a track
  list — drag tracks to reorder them (the playlist plays top-to-bottom). The "Add…"
  button (or drag-and-drop an MP3/WAV/OGG) adds a file to the playlist;
  the keyboard's **media keys** (previous / play-pause / next / stop / volume up-down /
  mute — `src/audio/media-keys.ts`) drive transport and volume; mute is also a toggle in
  Settings → Audio. The MediaSession API mirrors metadata + playback state to the OS lock
  screen. Everything is **session-only** (decoded in memory, never uploaded) — reloading
  restores the built-in playlist.
- **BGM auto-pick**: the scanner resolves the BGM as the first existing file of
  `music.mp3` → `music.ogg` → `music.wav` → `adventure.mp3` → `adventure.ogg` →
  `adventure.wav`; SFX = `pickup.wav` → `pickup.mp3` → `pickup.ogg`. Drop your track
  into `assets-src/audio/` as `music.mp3` and the built-in BGM swaps — no code edits.
- For your own music: compose in Pyxel → `pnpm assets` renders stems → DAW → export MP3 →
  drop in as `music.mp3` (or use the player's "Add…" button to audition without touching
  shipped assets). To play an audio file in the Pyxel sandbox:
  `pyxel.sounds[n].pcm("assets-src/audio/adventure.mp3")`.

## Directional & surrounding audio (3.1)

Positional sound is folded into a **4-channel 3.1 bus** — Left, Center, Right + a
low-passed **LFE** (subwoofer) send — capped at `MAX_CHANNELS = 4`.

- The pure math lives in `src/audio/spatial.ts` (`azimuthDeg`, `distance`,
  `distanceGain`, `surroundMix` — unit-tested): a source's horizontal azimuth
  (0 = ahead, + = right) pans constant-power across L/C/R, rear directions fold to the
  nearest side (no rear speakers), and distance falls off by inverse distance.
- The listener **is the camera**: `main.ts` points it at the eye position + view
  direction every frame, so sources re-pan live as you move and turn.
- API (on the `audio` singleton): `playSfxAt(name, {x,y,z})` for a one-shot positioned
  SFX; `startAmbient(name, {x,y,z})` → `AmbientHandle` for a looping surrounding sound
  (call `handle.stop()`); `setListener(position, forward, up)` to override the listener.
- Ambient/positional files are resolved like SFX (`<name>.wav` from `assets-src/audio/`);
  drop e.g. `ambient.wav` in and call `audio.startAmbient('ambient', {…})`. No ambient
  asset is shipped yet — the capability is wired and ready for authored audio.

## Tools

| Script | What it does |
|---|---|
| `tools/scan-assets.mjs` | scans `assets-src/{audio,models,ui,maps}` → copies to `public/assets/` + `public/maps/`, regenerates `manifest.generated.ts` + `sw.js` precache (also run by the Vite dev plugin on every change) |
| `tools/make-models.mjs` | generates the placeholder `.gltf` (two-cube player, enemy, item) into `assets-src/models/` |
| `tools/export-pyxel.py` | renders Pyxel chiptune → WAV (+ `legacy_*` stems) into `assets-src/audio/`, writes `.pyxres`, exports the image bank → PNG |
| `tools/assets.mjs` | orchestrator for `pnpm assets` (models + Pyxel; conda is best-effort; ends with a scan) |
| `tools/pyxel-edit.sh` | opens the Pyxel editor on `assets-src/pyxel/netinfantry.pyxres` (locates the env's `pyxel` binary, falls back to `conda run`) |

## Pyxel design sandbox (`pyxel-prototype/`)

A 2D Python prototype for tuning game *feel* (not the shipped game).

- Run: `conda run -n netinfantry-pyxel python pyxel-prototype/main.py` (window) or `--smoke` (headless).
- **BGM**: the sandbox loops the CC0 track `assets-src/audio/adventure.mp3` at startup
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
