import { describe, expect, it } from 'vitest';
import { flatMap, fromASCII } from '../sim/map.ts';
import { minimapGrid, tileColor, TILE_COLORS } from './palette.ts';

describe('palette', () => {
  it('maps tile ids to expected colours with a fallback for unknowns', () => {
    expect(tileColor(0)).toEqual([0.16, 0.18, 0.22]);
    expect(tileColor(3)).toEqual([0.16, 0.28, 0.5]); // water
    expect(tileColor(99)).toEqual([0.65, 0.25, 0.6]); // fallback
    expect(TILE_COLORS[1]).toEqual([0.38, 0.38, 0.44]); // wall
  });

  it('downsamples a map to at most maxDim cells per side', () => {
    const grid = minimapGrid(flatMap(4, 4), 2);
    expect(grid.width).toBe(2);
    expect(grid.height).toBe(2);
    expect(grid.tiles.length).toBe(4);
    for (const t of grid.tiles) expect(t).toBe(0);
  });

  it('preserves a wall cell when downsampling', () => {
    // 2×2 with a wall in the south-east; downsampled to 2×2 is identity.
    const map = fromASCII({ id: 'm', rows: ['..', '.#'] });
    const grid = minimapGrid(map, 2);
    expect(grid.width).toBe(2);
    expect(grid.height).toBe(2);
    expect(grid.tiles[3]).toBe(1); // south-east wall
  });
});
