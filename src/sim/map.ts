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

const GOWM_MAGIC = 0x474f574d; // 'GOWM'
const GOWM_VERSION = 1;

/**
 * Compact deterministic binary form of a `MapDef` (the payload that will live
 * inside the `.gowmap` ZIP; the ZIP layer is added later). Tile *ids* only are
 * serialized — custom tile definitions are reconstructed from `DEFAULT_TILE_DEFS`.
 */
export function mapToBytes(map: MapDef): Uint8Array {
  const enc = new TextEncoder();
  const id = enc.encode(map.id);
  const name = enc.encode(map.name);
  const players = map.spawns?.players ?? [];
  const enemies = map.spawns?.enemies ?? [];
  const items = map.spawns?.items ?? [];
  const spawnBytes = (l: Array<[number, number]>): number => 2 + l.length * 8;
  const total =
    4 + 1 + 4 + 4 + 4 + 4 + 2 + id.length + 2 + name.length + map.tiles.length +
    spawnBytes(players) + spawnBytes(enemies) + spawnBytes(items);
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);
  let o = 0;
  view.setUint32(o, GOWM_MAGIC); o += 4;
  view.setUint8(o, GOWM_VERSION); o += 1;
  view.setUint32(o, map.width); o += 4;
  view.setUint32(o, map.height); o += 4;
  view.setFloat32(o, map.cellSize); o += 4;
  view.setInt32(o, map.seed ?? 0); o += 4;
  view.setUint16(o, id.length); o += 2;
  bytes.set(id, o); o += id.length;
  view.setUint16(o, name.length); o += 2;
  bytes.set(name, o); o += name.length;
  bytes.set(map.tiles, o); o += map.tiles.length;
  o = writeSpawns(view, o, players);
  o = writeSpawns(view, o, enemies);
  o = writeSpawns(view, o, items);
  return bytes;
}

function writeSpawns(view: DataView, o: number, list: Array<[number, number]>): number {
  view.setUint16(o, list.length); o += 2;
  for (const [x, z] of list) {
    view.setFloat32(o, x); o += 4;
    view.setFloat32(o, z); o += 4;
  }
  return o;
}

/** Parse bytes produced by `mapToBytes`. Throws on bad magic/version or truncation. */
export function mapFromBytes(bytes: Uint8Array): MapDef {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 0;
  const need = (n: number): void => {
    if (o + n > bytes.length) throw new Error('mapFromBytes: truncated input');
  };
  need(4);
  if (view.getUint32(o) !== GOWM_MAGIC) throw new Error('mapFromBytes: bad magic');
  o += 4;
  need(1);
  const version = view.getUint8(o); o += 1;
  if (version !== GOWM_VERSION) throw new Error(`mapFromBytes: unsupported version ${version}`);

  need(4 + 4 + 4 + 4);
  const width = view.getUint32(o); o += 4;
  const height = view.getUint32(o); o += 4;
  const cellSize = view.getFloat32(o); o += 4;
  const seed = view.getInt32(o); o += 4;

  need(2);
  const idLen = view.getUint16(o); o += 2;
  need(idLen);
  const id = new TextDecoder().decode(bytes.subarray(o, o + idLen)); o += idLen;
  need(2);
  const nameLen = view.getUint16(o); o += 2;
  need(nameLen);
  const name = new TextDecoder().decode(bytes.subarray(o, o + nameLen)); o += nameLen;

  need(width * height);
  const tiles = bytes.slice(o, o + width * height); o += width * height;

  const players = readSpawns(view, o, need); o += 2 + players.length * 8;
  const enemies = readSpawns(view, o, need); o += 2 + enemies.length * 8;
  const items = readSpawns(view, o, need); o += 2 + items.length * 8;

  return {
    id,
    name,
    width,
    height,
    cellSize,
    tiles,
    tileDefs: DEFAULT_TILE_DEFS,
    spawns: { players, enemies, items },
    seed,
  };
}

function readSpawns(view: DataView, o: number, need: (n: number) => void): Array<[number, number]> {
  need(2);
  const n = view.getUint16(o); o += 2;
  need(n * 8);
  const out: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    out.push([view.getFloat32(o), view.getFloat32(o + 4)]);
    o += 8;
  }
  return out;
}
