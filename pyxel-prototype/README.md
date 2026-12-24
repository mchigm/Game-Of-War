# NetInfantry map editor (Pyxel)

A 2D map editor for NetInfantry's `.gowmap` maps, built on
[Pyxel](https://github.com/kitao/pyxel). It edits one Z-slice at a time in a
256×256 top-down window, pans over large maps, paints tiles, and writes edited
cells back to the map source. The shipped game is the TypeScript browser build;
this editor is an authoring tool.

## Setup (once)

```bash
conda env create -n netinfantry-pyxel python=3.12   # already created
conda activate netinfantry-pyxel
pip install pyxel
```

## Run

```bash
conda activate netinfantry-pyxel
python main.py [<map-id>]        # editor (map-id defaults to "sample")
python main.py --play [<map-id>] # move a player with the game's collision
python main.py --smoke           # headless self-test (prints one line)
```

Or from the repo root: `pnpm map:edit [<map-id>]`.

## Editor controls

- **arrows** — pan the 256×256 window over the map.
- **`[` `]`** — change Z-slice (single-slice maps have one).
- **`0`–`3`** — select tile (floor / wall / cover / water).
- **left-click** — paint the selected tile; **right-click** — erase to floor.
- **`P`** — save edits to `design/maps/<id>/map.json`, then run
  `pnpm map:pack <id>` to rebuild `public/maps/<id>.gowmap`.
- **`Q`** / **`Esc`** — quit.

## `--play` controls

**WASD** — move a player marker using the same collision rules as the game
(walls/cover are solid, water is slow, map bounds block). **`Q`** quits.

## Data

Maps live in `design/maps/<id>/` as `map.json` (+ optional `manifest.json` and
`generation.txt`). `map.json` holds `width`/`height`/`cellSize`/`seed`, a compact
hex `tiles` string (tile ids `0` floor · `1` wall · `2` cover · `3` water, `0–f`
reserved), and `spawns` (`players`/`enemies`/`items` as world `[x, z]`). A map may
also carry a `slices` array (one hex string per Z-layer) for multi-slice editing.
The TS engine reads the same format via `src/sim/gowmap.ts`.
