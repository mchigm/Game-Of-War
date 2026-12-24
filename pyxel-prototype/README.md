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
- **Live tuning:** `[` `]` player speed, `,` `.` pickup radius, `R` `T` enemy speed, `U` reset. Current values show on screen — port the numbers you like into `src/sim/world.ts`.
- Green = player, red = enemies, yellow = items; score = items collected.

## Design mapping to the TS engine

| Sandbox | TS engine |
|---|---|
| `PLAYER_SPEED`/`SPRINT_SPEED` px/s | `src/sim/world.ts` (6 / 9 m/s) |
| arena half-extent `BOUNDS` | `BOUNDS = 24` in world.ts |
| `PICKUP_RADIUS` | `PICKUP_RADIUS = 1.6` |
| deterministic `random.Random(seed)` | `mulberry32` (`src/core/rng.ts`) |
| palette constants | `COLOR` map in `src/main.ts` |
