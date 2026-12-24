# NetInfantry design sandbox (Pyxel)

A fast-iteration **game design** prototype for NetInfantry, using
[Pyxel](https://github.com/kitao/pyxel) (Python retro game engine).

**Purpose:** iterate on movement feel, palette, spawn density, and the pickup
loop in minutes instead of browser refresh cycles. Findings are ported into
the real engine (`src/sim`, `src/render`). This prototype is **not** the
shipped game — the shipped game is the TypeScript browser build (URL-only PWA,
WebGPU/WebGL2, WebRTC P2P networking), which Pyxel/Python cannot host.

## Setup (once)

```bash
conda env create -n netinfantry-pyxel python=3.12   # already created
conda activate netinfantry-pyxel
pip install pyxel
```

## Run

```bash
conda activate netinfantry-pyxel
python main.py            # opens the game window (Q or ESC quits)
python main.py --smoke    # headless self-test, prints one line
```

## Controls

- WASD — move; Shift — sprint; Q — quit.
- **Live tuning:** `[` `]` player speed, `,` `.` pickup radius, `R` `T` enemy speed, `U` reset. Current values show on screen.
- **`P` — save tuning** to `design/tuning.json`, the file the TypeScript engine (`src/sim/world.ts`) reads — so tuning here drives the real game directly (no manual porting).
- **`M` — toggle the BGM**: the sandbox loops `public/assets/audio/adventure.mp3` (the same CC0 track the game uses), loaded via `pyxel.sounds[7].pcm(...)` at runtime.
- Green = player, red = enemies, yellow = items; score = items collected.

## Design mapping to the TS engine

The sandbox and the engine share **`design/tuning.json`** (world units). The sandbox
scales by `SCALE = 10` px per world-unit; `P` writes the live values back to the file.

| Sandbox (px) | Shared value (tuning.json, world units) | TS engine (`src/sim/world.ts`) |
|---|---|---|
| `player_speed` / `sprint` | `playerSpeed` / `sprintSpeed` (6 / 9 m/s) | `PLAYER_SPEED` / `SPRINT_SPEED` |
| `pickup_radius` | `pickupRadius` (1.6) | `PICKUP_RADIUS` |
| `enemy_speed` | `enemySpeed` (3) | `ENEMY_SPEED` |
| `ENEMY_COUNT` / `ITEM_COUNT` | `enemyCount` / `itemCount` | `DEFAULT_*_COUNT` |
| deterministic `random.Random(seed)` | — | `mulberry32` (`src/core/rng.ts`) |
| palette constants | — | `COLOR` map in `src/main.ts` |
