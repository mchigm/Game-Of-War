/**
 * Deterministic map generator — the engine-side half of `generation.txt`.
 * Integer-hash value noise (no `Math.sin/cos`, only IEEE-deterministic
 * `+ − * /` for interpolation) so the same config yields identical tiles in TS
 * and a future Python port (Pyxel preview). Produces a `MapDef` directly.
 */

import { DEFAULT_TILE_DEFS, TILE_COVER, TILE_FLOOR, TILE_WALL, TILE_WATER, type MapDef } from './map.ts';

export interface GenConfig {
  seed: number;
  width: number;
  height: number;
  cellSize?: number;
  id?: string;
  /** Elevation below this (0..1) becomes water. */
  waterLevel?: number;
  /** Building noise above this becomes a wall (higher → fewer walls). */
  wallDensity?: number;
  /** Cover noise above this becomes half-height cover. */
  coverDensity?: number;
}

/** Deterministic 32-bit integer hash of (x, y, seed). */
function hash2(x: number, y: number, seed: number): number {
  let h = (seed | 0) + Math.imul(x | 0, 0x9e3779b1) + Math.imul(y | 0, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  h ^= h >>> 15;
  return h >>> 0;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smooth value noise in [0, 1] over a lattice of spacing `scale`. */
function valueNoise(x: number, y: number, seed: number, scale: number): number {
  const sx = x / scale;
  const sy = y / scale;
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const fx = sx - x0;
  const fy = sy - y0;
  const a = hash2(x0, y0, seed) / 0x100000000;
  const b = hash2(x0 + 1, y0, seed) / 0x100000000;
  const c = hash2(x0, y0 + 1, seed) / 0x100000000;
  const d = hash2(x0 + 1, y0 + 1, seed) / 0x100000000;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

/** Generate a deterministic tile map from a `GenConfig`. */
export function generateMap(config: GenConfig): MapDef {
  const width = config.width;
  const height = config.height;
  const seed = config.seed | 0;
  const waterLevel = config.waterLevel ?? 0.3;
  const wallDensity = config.wallDensity ?? 0.42;
  const coverDensity = config.coverDensity ?? 0.55;
  const tiles = new Uint8Array(width * height);

  for (let cy = 0; cy < height; cy++) {
    for (let cx = 0; cx < width; cx++) {
      const elevation = valueNoise(cx, cy, seed, 32);
      let tile = TILE_FLOOR;
      if (elevation < waterLevel) tile = TILE_WATER;
      else if (valueNoise(cx, cy, seed ^ 0x5f5f5f, 18) > wallDensity) tile = TILE_WALL;
      else if (valueNoise(cx, cy, seed ^ 0x3c3c3c, 10) > coverDensity) tile = TILE_COVER;
      tiles[cy * width + cx] = tile;
    }
  }

  const id = config.id ?? `gen-${config.seed}`;
  return {
    id,
    name: id,
    width,
    height,
    cellSize: config.cellSize ?? 1,
    tiles,
    tileDefs: DEFAULT_TILE_DEFS,
    spawns: undefined,
    seed,
  };
}
