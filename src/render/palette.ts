/**
 * Pure map→colour mapping and minimap grid sampling (no DOM). Shared by the
 * Babylon ground texturing and the 2D minimap overlay, and unit-testable in node.
 */

import type { MapDef } from '../sim/map.ts';

export type RGB = [number, number, number];

/** Per-tile base colours (0..1 RGB). */
export const TILE_COLORS: Record<number, RGB> = {
  0: [0.16, 0.18, 0.22], // floor
  1: [0.38, 0.38, 0.44], // wall
  2: [0.24, 0.36, 0.26], // cover
  3: [0.16, 0.28, 0.5], // water
};

export function tileColor(tile: number): RGB {
  return TILE_COLORS[tile] ?? [0.65, 0.25, 0.6];
}

export interface MinimapGrid {
  width: number;
  height: number;
  tiles: Uint8Array;
}

/** Nearest-sample the map down to at most `maxDim` cells per side (for the minimap). */
export function minimapGrid(map: MapDef, maxDim: number): MinimapGrid {
  const scale = Math.min(1, maxDim / Math.max(map.width, map.height));
  const width = Math.max(1, Math.round(map.width * scale));
  const height = Math.max(1, Math.round(map.height * scale));
  const tiles = new Uint8Array(width * height);
  for (let oy = 0; oy < height; oy++) {
    const sy = Math.min(map.height - 1, Math.floor((oy * map.height) / height));
    for (let ox = 0; ox < width; ox++) {
      const sx = Math.min(map.width - 1, Math.floor((ox * map.width) / width));
      tiles[oy * width + ox] = map.tiles[sy * map.width + sx] ?? 0;
    }
  }
  return { width, height, tiles };
}
