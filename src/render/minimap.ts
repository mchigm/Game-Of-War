/**
 * 2D minimap overlay. Draws a downsampled tile grid + player dots onto a canvas.
 * Browser-only (no node test); the pure tile/colour sampling lives in `palette.ts`.
 */

import type { MapDef } from '../sim/map.ts';
import { minimapGrid, tileColor } from './palette.ts';

export interface MinimapPlayer {
  x: number;
  z: number;
  self: boolean;
}

export class Minimap {
  private map: MapDef;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly maxDim: number;

  constructor(private readonly canvas: HTMLCanvasElement, map: MapDef, maxDim = 128) {
    this.map = map;
    this.maxDim = maxDim;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('minimap: 2d context unavailable');
    this.ctx = ctx;
  }

  setMap(map: MapDef): void {
    this.map = map;
  }

  draw(players: MinimapPlayer[]): void {
    const grid = minimapGrid(this.map, this.maxDim);
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cw = w / grid.width;
    const ch = h / grid.height;
    this.ctx.imageSmoothingEnabled = false;
    for (let oy = 0; oy < grid.height; oy++) {
      for (let ox = 0; ox < grid.width; ox++) {
        const [r, g, b] = tileColor(grid.tiles[oy * grid.width + ox]!);
        this.ctx.fillStyle = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
        this.ctx.fillRect(ox * cw, oy * ch, cw + 0.5, ch + 0.5);
      }
    }

    const hw = (this.map.width * this.map.cellSize) / 2;
    const hh = (this.map.height * this.map.cellSize) / 2;
    for (const p of players) {
      const px = ((p.x + hw) / (2 * hw)) * w;
      const py = ((hh - p.z) / (2 * hh)) * h; // north (+z) at top
      this.ctx.fillStyle = p.self ? '#3ddc66' : '#5a7cf0';
      this.ctx.fillRect(px - 2, py - 2, 4, 4);
    }
  }
}
