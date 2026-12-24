# Plan: NetInfantry asset + audio pipeline (merged M1–M3)

Scope: fold 3D models, 128–512-colour textures, pixel art, and music/SFX into
`NetInfantryGame`. Four earlier phases are merged into three milestones. Assumes
the **Babylon.js runtime** decision (see Decisions).

---

## Current state (verified)

- Engine P0–P5 implemented and committed (`09cdcdd`), 53 tests green, `README.md`,
  `AGENTS.md`, PWA icons. `pnpm dev / typecheck / test / build` work.
- Renderer is a **thin custom WebGPU/WebGL2 renderer**: one hardcoded cube
  (`cubeVertices()` in `src/render/math.ts`), position-only vertex input, one
  uniform `{ mvp, color }` per entity (`src/render/webgpu.ts`,
  `src/render/webgl2.ts`). `RenderEntity = { id, pos, yaw, scale, color }`.
  No UVs, normals, textures, animations, lighting, or audio.
- No asset pipeline at all: `public/` holds only icons + manifest + sw.
- Pyxel design sandbox: conda env `netinfantry-pyxel` (Python 3.12.16, Pyxel 3.0.8),
  `pyxel-prototype/main.py` (live-tuned 2D prototype). Not part of the TS build.
- Pyxel 3.0.8 facts (from its installed API docs):
  - 16-colour palette, 256×256 images (3 banks), 8 tilemap banks, 64 sounds,
    8 musics, 4 channels.
  - `Sound.save(filename, sec, ffmpeg=False)` / `Music.save(...)` → WAV (MP4 w/ FFmpeg).
  - `Sound.mml(code)` MML mode; `Sound.pcm("file.wav|ogg")` plays PCM audio in Pyxel.
  - Sound: notes C0–B4, tones Triangle/Square/Pulse/Noise + wavetable tones,
    volumes 0–7, effects (slide, vibrato, fade), `speed` (120 = 1 note/sec).
  - CLI: `pyxel edit [file.pyxres]`, `pyxel run`, `pyxel play`, `pyxel app2html`.
- This machine: public Nostr relays unreachable (zero relay sockets) → live
  two-browser WebRTC test remains blocked; unrelated to this plan.

## Decisions

- **Runtime: Babylon.js** (`@babylonjs/core` + `@babylonjs/loaders`, WebGPU engine
  with WebGL2 fallback). Revises the "thin custom renderer, no engine dependency"
  lock in `AGENTS.md` → "Babylon.js runtime, WebGPU with WebGL2 fallback".
  Rationale: dynamic 3D (skeletal/morph animation, PBR, lights, shadows),
  128–512-colour textures and audio are native; no glTF converter needed.
- **Authoring tools**
  - Pyxel editor (`pyxel edit assets-src/pyxel/netinfantry.pyxres`): 16-colour
    pixel art (HUD icons, decals, sprites), chiptune SFX and music composition.
  - Local DAW (REAPER/Logic/LMMS/FL Studio): music editing/mixing/mastering.
  - PlayCanvas Editor (free account) **or** Blender (offline) for low-poly
    animated `.glb` models. Fallback = Blender.
  - Krita/GIMP (or the model editor's material tools) for 128–512-colour textures.
- **Pyxel limits are explicit**: no 128–512-colour textures (16-colour palette),
  no DAW→Pyxel note import (one-way out only), 4 channels. Pyxel can play the
  DAW's final OGG in the prototype via `sound.pcm("….ogg")`.
- **Audio module stays renderer-independent** (`src/audio/audio.ts`, pure Web Audio).

## Optimised workflow

```
assets-src/   Pyxel .pyxres · editor .glb · Krita/GIMP .png · DAW project + stems
      │   pnpm assets      ← ONE command: Pyxel art + audio export, optional glb optimize
      ▼
public/assets/  models/*.glb · textures/*.webp · audio/*.ogg · ui/*.png
      │   src/assets/manifest.ts (kind → model / anim / texture / sfx / music)
      ▼
src/render/babylon-scene.ts (WebGPU → WebGL2) + src/audio/audio.ts → main.ts
      │   pnpm dev · pnpm build → dist/ · wrangler pages deploy dist
```

Workflow optimisations:
- One command (`pnpm assets`) runs every export — deterministic, CI-able, no manual copies.
- One manifest drives loading, preloading, the service-worker precache list, and diagnostics.
- Vertical slice first: one model + texture + SFX + music track end-to-end before bulk authoring.
- Art/audio and engine work can run in parallel — the manifest is the contract.
- Cube fallback kept: game never breaks while assets are half-authored.
- No separate deploy phase: each milestone's definition of done includes the browser
  matrix; deploy is the last line of M3.
- Audio stays decoupled from the renderer.

## Repo additions

```
assets-src/                  editable sources (never bundled)
  pyxel/netinfantry.pyxres   Pyxel editor resource file
  models/*.glb, textures/*.png, audio/*.wav (DAW stems)
public/assets/               shipped: models/glb, textures/, audio/*.ogg, ui/*.png
tools/
  assets.mjs                 orchestrator for `pnpm assets`
  export-pyxel.py            pyxres → PNG atlases + WAV audio/stems (Sound.save/Music.save)
  optimize-glb.mjs           optional: gltf-transform dedupe/quantize (or texture→WebP)
  pyxel-notes-to-midi.py     optional: notes/MML → MIDI for DAW note editing
src/assets/manifest.ts       typed manifest: entity kind → model, anims, texture, sfx, music
src/audio/audio.ts           Web Audio: decode OGG/MP3/WAV, looped music, one-shot SFX,
                             volume/mute, lazy init after first user gesture
src/render/babylon-scene.ts  Babylon engine (WebGPU → WebGL2), scene, asset loading, anims
```

## Milestones

### M1 — Pipeline + runtime swap (vertical slice)

1. `pnpm add @babylonjs/core @babylonjs/loaders`.
2. `src/render/babylon-scene.ts`: engine factory (try WebGPU engine, fall back to
   WebGL2), scene, camera from existing `Camera.poseFor` (1st/3rd-person preserved),
   directional light + ambient, ground; cube meshes as placeholders; per-entity
   transform interpolation from the same snapshot `prev`/`curr` in `main.ts`.
   Keep `Renderer`-like seam; update HUD backend label + diagnostics (engine name,
   GPU adapter, fps, quality) + auto-quality via engine hardware scaling level.
3. `src/audio/audio.ts`: manifest-driven preload, looped music, one-shot SFX,
   master volume/mute, first-gesture unlock. Wire a pickup SFX + background track.
4. `tools/export-pyxel.py` (+ `tools/assets.mjs`, `"assets"` script in `package.json`):
   - art: dump image banks → PNG atlases;
   - audio: `Sound.save` / `Music.save` → WAV in `assets-src/audio/pyxel-renders/`.
5. One end-to-end vertical slice: a `player.glb` (texture + idle anim) from
   PlayCanvas/Blender, one Pyxel SFX, one music track → `pnpm assets` → loaded and
   visible/audible in `pnpm dev`. Verify the editor's `.glb` export keeps animations.
6. Update `AGENTS.md` (renderer lock → Babylon; tooling section) and `README.md`.

Exit criteria: `pnpm typecheck && pnpm test && pnpm build` green; player visible as a
textured animated model at ~60 fps; SFX on pickup; music plays; WebGL2 fallback clean;
single-player regression clean.

### M2 — Content swap

1. Real models + anims for `player`, `enemy`, `item`; remove cube placeholders from
   normal play (keep fallback).
2. Pyxel pixel art: HUD icons/decals → PNG → UI.
3. Music: Pyxel composition → WAV stems (per channel) → DAW edit/mix/master → OGG →
   `public/assets/audio/` → game; optionally `sound.pcm()` in the Pyxel prototype so
   it plays the same master track.
4. Full `src/assets/manifest.ts`; optional `optimize-glb.mjs` (gltf-transform) and
   `pyxel-notes-to-midi.py` (MIDI bridge) only if needed.

Exit criteria: full asset set loaded; perf within budget; no cube placeholders in
normal play.

### M3 — Ship

1. Service worker: cache-first for hashed assets + precache list driven by the
   manifest; bump cache version.
2. Bundle pass: tree-shake Babylon imports, lazy-load loaders; size check.
3. Diagnostics overlay: engine backend, asset/audio counts, quality, still telemetry-free.
4. README/AGENTS final pass; `pnpm typecheck && pnpm test && pnpm build`; browser
   matrix (WebGL2 fallback too); `npx wrangler pages deploy dist`.

Exit criteria: final matrix passes; deployed URL playable; docs current.

## Risks / notes

- Babylon adds ~1–2 MB — lazy-load loaders, tree-shake.
- Confirm chosen editor exports `.glb` **with animations** in M1 (Blender fallback).
- Pyxel audio export is one-way; pick the DAW project as master for shipped music.
- Web Audio autoplay: unlock on first click/keypress.
- Pyxel stays 16-colour/256×256 — its role is pixel art + chiptune creation + WAV stems.
- If the custom renderer is kept instead: M1 needs a glTF converter + texture/lighting
  work, and animation becomes a feature ladder (TRS → skeletal → morph). Not planned here.

## Verification commands

`pnpm typecheck` · `pnpm test` · `pnpm build` · `pnpm dev` (browser smoke: HUD, diag `I`,
WebGL2 fallback, FPS) · `conda run -n netinfantry-pyxel python pyxel-prototype/main.py --smoke`
