"""NetInfantry map editor — Pyxel 2D editor for `.gowmap` maps.

Edits a map's tile grid (one Z-slice at a time, top-down) in a 256×256 window,
pans over the map, paints tiles, and saves edited cells back to the map source
(`design/maps/<id>/map.json`). Run `pnpm map:pack <id>` afterwards to rebuild the
`.gowmap` the engine loads. A `--play` mode exercises the same collision the game
uses (walls/cover solid, water slow); `--smoke` is a headless self-test.

Run:
    conda activate netinfantry-pyxel
    python main.py [--play] [--smoke] [<map-id>]   # map-id defaults to "sample"

Controls (editor):
    arrows / pan        [ ] change slice       0-3 select tile
    left-click paint    right-click erase (floor)   P save   Q/Esc quit
Controls (--play):
    WASD move (same collision)   Q/Esc quit
"""
import json
import os
import sys
import tempfile

import pyxel

W, H = 256, 256
CELL = 8  # px per cell → a 32×32-cell viewport
VIEW = W // CELL

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAPS_DIR = os.path.join(ROOT, "design", "maps")

# Tile ids (must match src/sim/map.ts).
FLOOR, WALL, COVER, WATER = 0, 1, 2, 3
TILE_NAMES = {FLOOR: "floor", WALL: "wall", COVER: "cover", WATER: "water"}
TILE_SOLID = {FLOOR: False, WALL: True, COVER: True, WATER: False}
TILE_COST = {FLOOR: 1, WALL: 1, COVER: 1, WATER: 2}
HEX = "0123456789abcdef"

# Pyxel default-16 palette indices used for tiles + HUD.
TILE_PAL = {FLOOR: 1, WALL: 6, COVER: 3, WATER: 12}
FALLBACK_PAL = 14
PAL_PLAYER = 11
PAL_ITEM = 10
PAL_TEXT = 7
PAL_BG = 0


class Map:
    """2D (optionally multi-slice) tile map + the game's collision rules."""

    def __init__(self, data):
        self.id = data.get("id", "map")
        self.name = data.get("name", self.id)
        self.width = int(data["width"])
        self.height = int(data["height"])
        self.cell_size = data.get("cellSize", 1)
        self.seed = data.get("seed")
        self.spawns = data.get("spawns", {})
        self._use_slices = "slices" in data
        raw = data["slices"] if self._use_slices else [data["tiles"]]
        self.slices = [[HEX.index(c) for c in s] for s in raw]
        n = self.width * self.height
        if any(len(s) != n for s in self.slices):
            raise ValueError(f"slice length != {n}")

    def tile_at(self, cx, cy, z):
        if cx < 0 or cx >= self.width or cy < 0 or cy >= self.height:
            return WALL
        return self.slices[z][cy * self.width + cx]

    def set_tile(self, cx, cy, z, t):
        self.slices[z][cy * self.width + cx] = t

    def half(self):
        return (self.width * self.cell_size) / 2, (self.height * self.cell_size) / 2

    def world_to_cell(self, x, z):
        hw, hh = self.half()
        return int((x + hw) / self.cell_size), int((z + hh) / self.cell_size)

    def cell_to_world(self, cx, cy):
        hw, hh = self.half()
        return (cx + 0.5) * self.cell_size - hw, (cy + 0.5) * self.cell_size - hh

    def is_solid(self, x, z, sl=0):
        return TILE_SOLID.get(self.tile_at(*self.world_to_cell(x, z), sl), True)

    def move_cost(self, x, z, sl=0):
        return TILE_COST.get(self.tile_at(*self.world_to_cell(x, z), sl), 1)

    def resolve_move(self, x, z, dx, dz, sl=0):
        nx, nz = x + dx, z + dz
        if self.is_solid(nx, z, sl):
            nx = x
        if self.is_solid(nx, nz, sl):
            nz = z
        return nx, nz

    def to_json(self):
        out = {
            "id": self.id,
            "name": self.name,
            "width": self.width,
            "height": self.height,
            "cellSize": self.cell_size,
            "seed": self.seed,
        }
        enc = lambda tiles: "".join(HEX[t] for t in tiles)
        if self._use_slices:
            out["slices"] = [enc(s) for s in self.slices]
        else:
            out["tiles"] = enc(self.slices[0])
        if self.spawns:
            out["spawns"] = self.spawns
        return out


def load_map(map_id):
    with open(os.path.join(MAPS_DIR, map_id, "map.json"), encoding="utf-8") as f:
        return Map(json.load(f))


def save_map_to(path, m):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(m.to_json(), f, indent=2)
        f.write("\n")


def save_map(map_id, m):
    save_map_to(os.path.join(MAPS_DIR, map_id, "map.json"), m)


# --- editor state ----------------------------------------------------------
map_id = "sample"
m = None
cam_x = 0
cam_y = 0
slice_idx = 0
selected_tile = WALL
msg = ""
player = [0.0, 0.0]


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def update():
    global cam_x, cam_y, slice_idx, selected_tile, msg
    if pyxel.btnp(pyxel.KEY_Q) or pyxel.btnp(pyxel.KEY_ESCAPE):
        pyxel.quit()
    if pyxel.btnp(pyxel.KEY_LEFTBRACKET):
        slice_idx = max(0, slice_idx - 1)
    if pyxel.btnp(pyxel.KEY_RIGHTBRACKET):
        slice_idx = min(len(m.slices) - 1, slice_idx + 1)
    for k in (pyxel.KEY_0, pyxel.KEY_1, pyxel.KEY_2, pyxel.KEY_3):
        if pyxel.btnp(k):
            selected_tile = k - pyxel.KEY_0

    if pyxel.btn(pyxel.KEY_LEFT):
        cam_x -= 1
    if pyxel.btn(pyxel.KEY_RIGHT):
        cam_x += 1
    if pyxel.btn(pyxel.KEY_UP):
        cam_y -= 1
    if pyxel.btn(pyxel.KEY_DOWN):
        cam_y += 1
    cam_x = clamp(cam_x, 0, max(0, m.width - VIEW))
    cam_y = clamp(cam_y, 0, max(0, m.height - VIEW))

    left = pyxel.btn(pyxel.MOUSE_BUTTON_LEFT)
    right = pyxel.btn(pyxel.MOUSE_BUTTON_RIGHT)
    if left or right:
        px = cam_x + pyxel.mouse_x // CELL
        py = cam_y + pyxel.mouse_y // CELL
        if 0 <= px < m.width and 0 <= py < m.height:
            m.set_tile(px, py, slice_idx, selected_tile if left else FLOOR)

    if pyxel.btnp(pyxel.KEY_P):
        save_map(map_id, m)
        msg = f"saved {map_id}/map.json (pnpm map:pack {map_id})"


def draw_map():
    for oy in range(VIEW):
        for ox in range(VIEW):
            cx, cy = cam_x + ox, cam_y + oy
            if 0 <= cx < m.width and 0 <= cy < m.height:
                t = m.tile_at(cx, cy, slice_idx)
                pyxel.rect(ox * CELL, oy * CELL, CELL, CELL, TILE_PAL.get(t, FALLBACK_PAL))
    for sx, sz in m.spawns.get("players", []):
        cx, cy = m.world_to_cell(sx, sz)
        if cam_x <= cx < cam_x + VIEW and cam_y <= cy < cam_y + VIEW:
            pyxel.rectb((cx - cam_x) * CELL, (cy - cam_y) * CELL, CELL, CELL, PAL_PLAYER)


def draw():
    pyxel.cls(PAL_BG)
    draw_map()
    pyxel.rect(0, 0, W, 26, PAL_BG)
    pyxel.text(3, 3, f"{m.id} {m.width}x{m.height} slice {slice_idx}/{len(m.slices) - 1} tile {TILE_NAMES[selected_tile]}", PAL_TEXT)
    pyxel.text(3, 12, "[ ] slice  0-3 tile  arrows pan  L/R click paint  P save  Q quit", PAL_TEXT)
    if msg:
        pyxel.text(3, 21, msg, PAL_ITEM)


# --- play test (same collision) -------------------------------------------
def init_player():
    global player
    if m.spawns.get("players"):
        player = list(m.spawns["players"][0])
    else:
        player = list(m.cell_to_world(m.width // 2, m.height // 2))


def update_play():
    global cam_x, cam_y
    if pyxel.btnp(pyxel.KEY_Q) or pyxel.btnp(pyxel.KEY_ESCAPE):
        pyxel.quit()
    dx = int(pyxel.btn(pyxel.KEY_D)) - int(pyxel.btn(pyxel.KEY_A))
    dz = int(pyxel.btn(pyxel.KEY_S)) - int(pyxel.btn(pyxel.KEY_W))
    cost = m.move_cost(player[0], player[1], slice_idx)
    step = 6.0 / 60.0
    player[0], player[1] = m.resolve_move(player[0], player[1], dx * step / cost, dz * step / cost, slice_idx)
    cx, cy = m.world_to_cell(player[0], player[1])
    cam_x = clamp(cx - VIEW // 2, 0, max(0, m.width - VIEW))
    cam_y = clamp(cy - VIEW // 2, 0, max(0, m.height - VIEW))


def draw_play():
    pyxel.cls(PAL_BG)
    draw_map()
    cx, cy = m.world_to_cell(player[0], player[1])
    pyxel.rect((cx - cam_x) * CELL + 2, (cy - cam_y) * CELL + 2, CELL - 4, CELL - 4, PAL_PLAYER)
    pyxel.text(3, 3, f"{m.id}  WASD move (same collision)  Q quit", PAL_TEXT)


# --- smoke self-test -------------------------------------------------------
def smoke(mid):
    mp = load_map(mid)
    assert mp.width * mp.height == len(mp.slices[0]), "tile count mismatch"
    assert mp.tile_at(0, 0, 0) == WALL, "expected wall border at (0,0)"
    assert mp.tile_at(1, 1, 0) == FLOOR, "expected floor at (1,1)"
    # collision: wall solid; a westward move from floor (1,1) is blocked by (0,1).
    fx, fz = mp.cell_to_world(1, 1)
    assert mp.is_solid(*mp.cell_to_world(0, 0), 0) is True
    nx, _ = mp.resolve_move(fx, fz, -mp.cell_size, 0, 0)
    assert nx == fx, "move into a wall was not blocked"
    # edit → save to a temp file → reload → verify the edit persisted.
    mp.set_tile(1, 1, 0, WATER)
    tmp = os.path.join(tempfile.gettempdir(), "gowmap-smoke-map.json")
    save_map_to(tmp, mp)
    m2 = Map(json.load(open(tmp, encoding="utf-8")))
    assert m2.tile_at(1, 1, 0) == WATER, "edit did not persist"
    print(f"smoke ok: {mp.id} {mp.width}x{mp.height} tiles={len(mp.slices[0])} "
          f"slices={len(mp.slices)} collision+save ok")


def main():
    mode = "edit"
    mid = "sample"
    for a in sys.argv[1:]:
        if a == "--smoke":
            mode = "smoke"
        elif a == "--play":
            mode = "play"
        elif not a.startswith("--"):
            mid = a

    global m, map_id
    map_id = mid
    m = load_map(mid)

    if mode == "smoke":
        smoke(mid)
        return

    pyxel.init(W, H, title=f"NetInfantry map editor — {mid}", fps=60)
    if mode == "play":
        init_player()
        pyxel.run(update_play, draw_play)
    else:
        pyxel.run(update, draw)


if __name__ == "__main__":
    main()
