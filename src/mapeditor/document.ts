/**
 * Headless map document — the pure core behind the browser map editor (and any
 * future MCP/ACP adapter). Wraps a `MapDef` + `.gowmap` manifest, opens/exports
 * the `.gowmap` ZIP, and exposes tile edits. No DOM.
 */

import {
  GOWMAP_FORMAT,
  GOWMAP_VERSION,
  packGowmap,
  unpackGowmap,
  type GowmapManifest,
} from '../sim/gowmap.ts';
import { flatMap, TILE_WALL, type MapDef } from '../sim/map.ts';

export class MapDocument {
  private constructor(
    readonly map: MapDef,
    readonly manifest: GowmapManifest,
    readonly generationTxt: string | undefined,
  ) {}

  static create(map: MapDef = flatMap(), manifest?: GowmapManifest, generationTxt?: string): MapDocument {
    return new MapDocument(map, manifest ?? defaultManifest(map), generationTxt);
  }

  static open(bytes: Uint8Array): MapDocument {
    const a = unpackGowmap(bytes);
    return new MapDocument(a.map, a.manifest, a.generationTxt);
  }

  export(): Uint8Array {
    return packGowmap({ map: this.map, manifest: this.manifest, generationTxt: this.generationTxt });
  }

  get width(): number {
    return this.map.width;
  }

  get height(): number {
    return this.map.height;
  }

  get cellSize(): number {
    return this.map.cellSize;
  }

  tileAt(cx: number, cy: number): number {
    if (cx < 0 || cx >= this.width || cy < 0 || cy >= this.height) return TILE_WALL;
    return this.map.tiles[cy * this.width + cx] ?? TILE_WALL;
  }

  setTile(cx: number, cy: number, tile: number): void {
    if (cx < 0 || cx >= this.width || cy < 0 || cy >= this.height) return;
    this.map.tiles[cy * this.width + cx] = tile;
  }

  /** Flood-fill the contiguous region of the same tile from (cx, cy). Returns cells changed. */
  fill(cx: number, cy: number, tile: number): number {
    const w = this.width;
    const h = this.height;
    if (cx < 0 || cx >= w || cy < 0 || cy >= h) return 0;
    const target = this.map.tiles[cy * w + cx] ?? 0;
    if (target === tile) return 0;
    const stack: Array<[number, number]> = [[cx, cy]];
    let filled = 0;
    while (stack.length > 0) {
      const [x, y] = stack.pop()!;
      if (x < 0 || x >= w || y < 0 || y >= h) continue;
      const i = y * w + x;
      if (this.map.tiles[i] !== target) continue;
      this.map.tiles[i] = tile;
      filled++;
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    return filled;
  }
}

function defaultManifest(map: MapDef): GowmapManifest {
  return { format: GOWMAP_FORMAT, version: GOWMAP_VERSION, id: map.id, name: map.name };
}
