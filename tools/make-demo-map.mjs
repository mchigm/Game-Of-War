#!/usr/bin/env node
/**
 * Regenerates the demo map (design/maps/demo/) — the map that demonstrates
 * every implemented map-making feature. Run via `pnpm map:demo` (also packs
 * the .gowmap), or `node tools/make-demo-map.mjs`.
 *
 * KEEP UP TO DATE: when a new map feature lands (tile kind, slice, spawn
 * class, manifest field, …), add it here AND extend
 * `src/sim/demo.test.ts`, which enforces that the demo covers every feature.
 * See AUTHORING.md → Maps.
 *
 * Legend: '.' floor (0) · '#' wall (1) · 'c' cover (2) · '~' water (3)
 * Spawns are given as cells and validated: players must land on floor,
 * enemies/items on any walkable cell (floor or water).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(process.cwd());
const outDir = resolve(root, 'design/maps/demo');

const WIDTH = 16;
const HEIGHT = 16;
const CELL = 1;
const SEED = 42;

// 16 rows × 16 cols. Row 0 = northernmost (+z).
const ROWS = [
  '################',
  '#..............#',
  '#..##...~~~~...#',
  '#..##...~~~~...#',
  '#.......~~~~...#',
  '#...cc.........#',
  '#...cc..##..cc.#',
  '#......##......#',
  '#..####....##..#',
  '#..####...##...#',
  '#........~~....#',
  '#........~~....#',
  '#..............#',
  '#....cc........#',
  '#..............#',
  '################',
];

const LEGEND = { '.': 0, '#': 1, c: 2, '~': 3 };
const SOLID = new Set([1, 2]);

if (ROWS.length !== HEIGHT) throw new Error(`rows ${ROWS.length} != height ${HEIGHT}`);
for (const row of ROWS) {
  if (row.length !== WIDTH) throw new Error(`row length ${row.length} != width ${WIDTH}: "${row}"`);
  for (const ch of row) if (!(ch in LEGEND)) throw new Error(`unknown char "${ch}"`);
}

const tiles = ROWS.join('').replace(/./g, (ch) => String(LEGEND[ch]));

/** World-space center of a cell (mirrors src/sim/map.ts cellToWorld). */
function cellWorld(cx, cy) {
  return [(cx + 0.5) * CELL - (WIDTH * CELL) / 2, (cy + 0.5) * CELL - (HEIGHT * CELL) / 2];
}

const tileAt = (cx, cy) => LEGEND[ROWS[cy][cx]];

/** Build [x, z] spawns from cells; assert walkability. */
function spawns(cells, { floorOnly = false } = {}) {
  return cells.map(([cx, cy]) => {
    const t = tileAt(cx, cy);
    if (SOLID.has(t)) throw new Error(`spawn cell (${cx},${cy}) is solid (tile ${t})`);
    if (floorOnly && t !== 0) throw new Error(`player spawn (${cx},${cy}) must be floor (tile ${t})`);
    return cellWorld(cx, cy);
  });
}

const map = {
  id: 'demo',
  name: 'Feature Demo Map',
  width: WIDTH,
  height: HEIGHT,
  cellSize: CELL,
  seed: SEED,
  tiles,
  spawns: {
    // One player per quadrant (4 slots) — demonstrates per-slot authored spawns.
    players: spawns([[2, 2], [12, 2], [2, 13], [13, 13]], { floorOnly: true }),
    // Wandering AI patrol points (walkable, in the open rooms).
    enemies: spawns([[7, 5], [7, 10], [13, 8], [10, 7]]),
    // Pickups spread across rooms (one near the south pond).
    items: spawns([[2, 6], [12, 12], [6, 5], [10, 11], [1, 10], [14, 4]]),
  },
};

const manifest = {
  format: 'gowmap',
  version: 1,
  id: map.id,
  name: map.name,
  createdAt: '2026-12-25',
  author: 'NetInfantry team',
  generation: {
    seed: SEED,
    width: WIDTH,
    height: HEIGHT,
    cellSize: CELL,
    slices: 1, // single Z-slice today; grows when runtime slice support lands (issue #8)
    waterLevel: 0.2,
    wallDensity: 0.25,
    coverDensity: 0.1,
    playerSpawns: map.spawns.players.length,
    enemySpawns: map.spawns.enemies.length,
    itemSpawns: map.spawns.items.length,
  },
  packs: {
    modelpacks: [], // reserved: model/texture packs (future)
    resourcepacks: [], // reserved: resource packs (future)
    behaviorpacks: [], // reserved: behaviour packs tune IM functions etc. (future)
  },
  // Map settings applied by the engine at load time. firstPersonOnly=false here
  // so the demo stays usable in 3rd person; the sample map sets it true (FP-only).
  settings: {
    camera: { firstPersonOnly: false },
  },
  extensions: {
    features: ['tiles', 'spawns', 'cover', 'water', 'seed', 'cellSize'],
  },
};

const generationTxt = [
  'Demo map — demonstrates every implemented map-making feature:',
  '  tiles: 0 floor · 1 wall · 2 cover · 3 water',
  '  spawns: players (4 slots) · enemies · items',
  '  cellSize 1 · seed 42 · single slice',
  'Update this map whenever a new map feature is implemented (see AUTHORING.md).',
  'seed 42',
  'width 16',
  'height 16',
  'water 0',
  'wall 0',
  'cover 0',
  'slices 1',
  '',
].join('\n');

mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'map.json'), JSON.stringify(map, null, 2) + '\n');
writeFileSync(resolve(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
writeFileSync(resolve(outDir, 'generation.txt'), generationTxt);
console.log(`wrote design/maps/demo/{map.json,manifest.json,generation.txt} (${WIDTH}x${HEIGHT})`);
