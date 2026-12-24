/**
 * Pure map model — no DOM, no timers, no implicit Date.now(). Runs identically
 * in the sim worker and under Vitest. A `MapDef` is a grid of tile ids (top-view
 * X×Y) plus tile definitions, spawn points, and dimensions. Slices (Z) and the
 * `.gowmap` ZIP container are layered on top of this in later phases; this module
 * is the runtime core the sim actually uses.
 */

export const TILE_FLOOR = 0;
export const TILE_WALL = 1;
export const TILE_COVER = 2;
export const TILE_WATER = 3;

export interface TileDef {
  name: string;
  /** Blocks movement. */
  solid: boolean;
  /** Movement cost: 1 = normal, >1 = slow (e.g. water = 2 → half speed). */
  moveCost: number;
}

export interface MapSpawns {
  /** World-space [x, z] start for each player slot (index = slot). */
  players?: Array<[number, number]>;
  enemies?: Array<[number, number]>;
  items?: Array<[number, number]>;
}

export interface MapDef {
  id: string;
  name: string;
  /** Cells along X (east-west). */
  width: number;
  /** Cells along Y (north-south) → mapped to sim `z`. */
  height: number;
  /** World units per cell (default 1). */
  cellSize: number;
  /** Row-major `width * height` tile ids. */
  tiles: Uint8Array;
  tileDefs: Record<number, TileDef>;
  spawns?: MapSpawns;
  seed?: number;
}

export const DEFAULT_TILE_DEFS: Record<number, TileDef> = {
  [TILE_FLOOR]: { name: 'floor', solid: false, moveCost: 1 },
  [TILE_WALL]: { name: 'wall', solid: true, moveCost: 1 },
  [TILE_COVER]: { name: 'cover', solid: true, moveCost: 1 },
  [TILE_WATER]: { name: 'water', solid: false, moveCost: 2 },
};

const DEFAULT_LEGEND: Record<string, number> = {
  '.': TILE_FLOOR,
  '#': TILE_WALL,
  c: TILE_COVER,
  '~': TILE_WATER,
};

export interface ASCIIMapInput {
  id: string;
  name?: string;
  cellSize?: number;
  /** One string per row; row 0 = northernmost (+z). Shorter rows are padded with floor. */
  rows: string[];
  legend?: Record<string, number>;
  tileDefs?: Record<number, TileDef>;
  spawns?: MapSpawns;
  seed?: number;
}

/** Build a `MapDef` from ASCII rows (authoring/tests). */
export function fromASCII(input: ASCIIMapInput): MapDef {
  const legend = input.legend ?? DEFAULT_LEGEND;
  const height = input.rows.length;
  const width = Math.max(0, ...input.rows.map((r) => r.length));
  const tiles = new Uint8Array(width * height);
  for (let cy = 0; cy < height; cy++) {
    const row = input.rows[cy]!;
    for (let cx = 0; cx < width; cx++) {
      const ch = row[cx] ?? '.';
      const id = legend[ch];
      if (id === undefined) throw new Error(`unknown tile char "${ch}"`);
      tiles[cy * width + cx] = id;
    }
  }
  return {
    id: input.id,
    name: input.name ?? input.id,
    width,
    height,
    cellSize: input.cellSize ?? 1,
    tiles,
    tileDefs: input.tileDefs ?? DEFAULT_TILE_DEFS,
    spawns: input.spawns,
    seed: input.seed,
  };
}

/** Flat open arena (the default world when no map is supplied). */
export function flatMap(width = 48, height = 48, cellSize = 1, id = 'flat-48'): MapDef {
  return {
    id,
    name: id,
    width,
    height,
    cellSize,
    tiles: new Uint8Array(width * height).fill(TILE_FLOOR),
    tileDefs: DEFAULT_TILE_DEFS,
    spawns: undefined,
    seed: undefined,
  };
}

/** Half-extents of the map in world units ([x, z]). */
export function mapHalfExtents(map: MapDef): [number, number] {
  return [(map.width * map.cellSize) / 2, (map.height * map.cellSize) / 2];
}

/** World → cell indices. Out-of-bounds coordinates produce out-of-range indices. */
export function worldToCell(map: MapDef, x: number, z: number): [number, number] {
  const [hw, hh] = mapHalfExtents(map);
  return [Math.floor((x + hw) / map.cellSize), Math.floor((z + hh) / map.cellSize)];
}

/** Cell center → world coordinates. */
export function cellToWorld(map: MapDef, cx: number, cy: number): [number, number] {
  const [hw, hh] = mapHalfExtents(map);
  return [(cx + 0.5) * map.cellSize - hw, (cy + 0.5) * map.cellSize - hh];
}

/** Tile id at a cell; out-of-bounds reads as wall (blocked). */
export function tileAt(map: MapDef, cx: number, cy: number): number {
  if (cx < 0 || cx >= map.width || cy < 0 || cy >= map.height) return TILE_WALL;
  return map.tiles[cy * map.width + cx] ?? TILE_WALL;
}

/** Whether the tile at a world position blocks movement (out-of-bounds = blocked). */
export function isSolidAtWorld(map: MapDef, x: number, z: number): boolean {
  const [cx, cy] = worldToCell(map, x, z);
  const tile = tileAt(map, cx, cy);
  return map.tileDefs[tile]?.solid ?? true;
}

/** Movement cost at a world position (1 = normal, 2 = half speed, …). */
export function moveCostAtWorld(map: MapDef, x: number, z: number): number {
  const [cx, cy] = worldToCell(map, x, z);
  const tile = tileAt(map, cx, cy);
  return map.tileDefs[tile]?.moveCost ?? 1;
}

/**
 * Axis-separated collision: move along X then Z, cancelling an axis when the
 * destination cell is solid. Out-of-bounds cells are solid, so this also clamps
 * entities to the map bounds.
 */
export function resolveMove(map: MapDef, x: number, z: number, dx: number, dz: number): [number, number] {
  let nx = x + dx;
  let nz = z + dz;
  if (isSolidAtWorld(map, nx, z)) nx = x;
  if (isSolidAtWorld(map, nx, nz)) nz = z;
  return [nx, nz];
}

/**
 * Deterministic FNV-1a 32-bit hash over id, dimensions, cell size, seed, and the
 * tile grid — used to detect map mismatch between peers.
 */
export function mapHash(map: MapDef): string {
  let h = 0x811c9dc5;
  const mix = (b: number): void => {
    h ^= b & 0xff;
    h = Math.imul(h, 0x01000193);
  };
  for (const c of map.id) mix(c.charCodeAt(0));
  for (const n of [map.width, map.height, map.cellSize, map.seed ?? 0]) {
    const v = n >>> 0;
    mix(v & 0xff);
    mix((v >>> 8) & 0xff);
    mix((v >>> 16) & 0xff);
    mix((v >>> 24) & 0xff);
  }
  for (let i = 0; i < map.tiles.length; i++) mix(map.tiles[i] ?? 0);
  return (h >>> 0).toString(16).padStart(8, '0');
}
