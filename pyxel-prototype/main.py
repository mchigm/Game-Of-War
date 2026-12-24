"""NetInfantry design sandbox — Pyxel prototype with LIVE TUNING.

A fast-iteration sandbox for GAME DESIGN: movement feel, palette, spawn
density, and the pickup loop. Tune speeds/radius live with keys (values shown
on screen), then port the numbers you like into the TypeScript engine
(`src/sim/world.ts`). This Python prototype is NOT the shipped game.

Run:
    conda activate netinfantry-pyxel
    python main.py            # opens the game window (Q or ESC to quit)
    python main.py --smoke    # headless self-test (prints a line, no window)

Controls:
    WASD move  SHIFT sprint  Q quit
    [ ]  player speed        , .  pickup radius
    R T  enemy speed         U    reset tuning to defaults

Design language mirrors the TS game: green = player, red = enemies,
yellow = items; score = items collected.
"""
import math
import random
import sys

import pyxel

W, H = 256, 256
BOUNDS = 112  # half-extent of the arena in px

# Default tuning (mirrors src/sim/world.ts: 6/9 m/s, PICKUP_RADIUS 1.6, ENEMY_SPEED 3)
DEFAULT_PLAYER_SPEED = 60.0  # px/s
DEFAULT_ENEMY_SPEED = 30.0
DEFAULT_PICKUP_RADIUS = 8.0
SPRINT_MULT = 1.5
ENEMY_COUNT = 4
ITEM_COUNT = 6

# Live-tunable values (adjust with keys, read the HUD, port to world.ts)
player_speed = DEFAULT_PLAYER_SPEED
enemy_speed = DEFAULT_ENEMY_SPEED
pickup_radius = DEFAULT_PICKUP_RADIUS

C_BG = 1
C_BORDER = 5
C_PLAYER = 11
C_ENEMY = 8
C_ITEM = 10
C_TEXT = 7


class Entity:
    def __init__(self, x, z, kind):
        self.x = x
        self.z = z
        self.kind = kind
        self.dir_x = 0.0
        self.dir_z = 0.0
        self.timer = 0.0


class World:
    """Top-down arena with player, wandering enemies, and items to collect."""

    def __init__(self, seed=1337):
        self.rng = random.Random(seed)  # deterministic spawns so iterations compare
        self.player = Entity(0, 0, "player")
        self.entities = [self.player]
        for _ in range(ENEMY_COUNT):
            self.entities.append(Entity(*self.spawn(), "enemy"))
        for _ in range(ITEM_COUNT):
            self.entities.append(Entity(*self.spawn(), "item"))
        self.score = 0

    def spawn(self):
        return (self.rng.uniform(-BOUNDS, BOUNDS), self.rng.uniform(-BOUNDS, BOUNDS))

    def step(self, dt, move_x, move_z, sprint):
        p = self.player
        speed = player_speed * (SPRINT_MULT if sprint else 1.0)
        p.x = max(-BOUNDS, min(BOUNDS, p.x + move_x * speed * dt))
        p.z = max(-BOUNDS, min(BOUNDS, p.z + move_z * speed * dt))

        for e in self.entities:
            if e.kind != "enemy":
                continue
            e.timer -= dt
            if e.timer <= 0 or abs(e.x) > BOUNDS or abs(e.z) > BOUNDS:
                angle = self.rng.random() * 2 * math.pi
                e.dir_x, e.dir_z = math.cos(angle), math.sin(angle)
                e.timer = 1.0 + self.rng.random() * 3.0
                e.x = max(-BOUNDS, min(BOUNDS, e.x))
                e.z = max(-BOUNDS, min(BOUNDS, e.z))
            e.x += e.dir_x * enemy_speed * dt
            e.z += e.dir_z * enemy_speed * dt

        for e in self.entities:
            if e.kind != "item":
                continue
            if abs(e.x - p.x) < pickup_radius and abs(e.z - p.z) < pickup_radius:
                self.score += 1
                e.x, e.z = self.spawn()


world = World()


def update():
    global player_speed, enemy_speed, pickup_radius
    if pyxel.btn(pyxel.KEY_Q):
        pyxel.quit()
    if pyxel.btnp(pyxel.KEY_LEFTBRACKET):
        player_speed = max(10.0, player_speed - 5.0)
    if pyxel.btnp(pyxel.KEY_RIGHTBRACKET):
        player_speed += 5.0
    if pyxel.btnp(pyxel.KEY_COMMA):
        pickup_radius = max(2.0, pickup_radius - 0.5)
    if pyxel.btnp(pyxel.KEY_PERIOD):
        pickup_radius += 0.5
    if pyxel.btnp(pyxel.KEY_R):
        enemy_speed = max(0.0, enemy_speed - 2.0)
    if pyxel.btnp(pyxel.KEY_T):
        enemy_speed += 2.0
    if pyxel.btnp(pyxel.KEY_U):
        player_speed = DEFAULT_PLAYER_SPEED
        enemy_speed = DEFAULT_ENEMY_SPEED
        pickup_radius = DEFAULT_PICKUP_RADIUS

    move_x = int(pyxel.btn(pyxel.KEY_D)) - int(pyxel.btn(pyxel.KEY_A))
    move_z = int(pyxel.btn(pyxel.KEY_S)) - int(pyxel.btn(pyxel.KEY_W))
    sprint = pyxel.btn(pyxel.KEY_LSHIFT) or pyxel.btn(pyxel.KEY_RSHIFT)
    world.step(1.0 / 60.0, move_x, move_z, sprint)


def sx(x):
    return W // 2 + int(x)


def sy(z):
    return H // 2 + int(z)


def draw():
    pyxel.cls(C_BG)
    pyxel.rectb(1, 1, W - 2, H - 2, C_BORDER)
    for e in world.entities:
        if e.kind == "player":
            pyxel.rect(sx(e.x) - 3, sy(e.z) - 3, 7, 7, C_PLAYER)
        elif e.kind == "enemy":
            pyxel.rect(sx(e.x) - 3, sy(e.z) - 3, 7, 7, C_ENEMY)
        else:
            pyxel.rect(sx(e.x) - 2, sy(e.z) - 2, 5, 5, C_ITEM)
    pyxel.text(4, 3, f"score {world.score}  WASD move  SHIFT sprint  Q quit", C_TEXT)
    pyxel.text(
        4,
        11,
        f"speed {player_speed:.0f}  sprint {player_speed * SPRINT_MULT:.0f}  "
        f"enemy {enemy_speed:.0f}  pickup {pickup_radius:.1f}",
        C_TEXT,
    )
    pyxel.text(4, 19, "[ ] speed   , . pickup   R T enemy   U reset", C_TEXT)


def smoke():
    pyxel.init(W, H, headless=True)
    for _ in range(120):
        update()
        draw()
    print(f"smoke ok: entities={len(world.entities)} score={world.score} "
          f"speed={player_speed:.0f} enemy={enemy_speed:.0f} pickup={pickup_radius:.1f}")


def main():
    pyxel.init(W, H, title="NetInfantry design sandbox", fps=60)
    pyxel.run(update, draw)


if __name__ == "__main__":
    if "--smoke" in sys.argv:
        smoke()
    else:
        main()
