import { describe, expect, it } from 'vitest';
import { World } from './world.ts';
import type { InputState } from './protocol.ts';
import {
  TILE_FLOOR,
  TILE_WALL,
  TILE_WATER,
  cellToWorld,
  flatMap,
  fromASCII,
  isSolidAtWorld,
  mapHash,
  mapHalfExtents,
  moveCostAtWorld,
  resolveMove,
  worldToCell,
} from './map.ts';

const forward = new Map<number, InputState>([[0, { moveX: 0, moveZ: 1, yaw: 0, sprint: false }]]);

describe('map: ASCII parsing', () => {
  it('parses rows and the legend into a grid', () => {
    const map = fromASCII({ id: 't', rows: ['.', '#', '~'] });
    expect(map.width).toBe(1);
    expect(map.height).toBe(3);
    expect(map.tiles[0]).toBe(TILE_FLOOR);
    expect(map.tiles[1]).toBe(TILE_WALL);
    expect(map.tiles[2]).toBe(TILE_WATER);
  });

  it('pads short rows with floor and derives width', () => {
    const map = fromASCII({ id: 't', rows: ['.#', '#'] });
    expect(map.width).toBe(2);
    expect(map.height).toBe(2);
    expect(map.tiles[2]).toBe(TILE_WALL); // row 1, col 0 ('#')
    expect(map.tiles[3]).toBe(TILE_FLOOR); // row 1, col 1 padded
  });

  it('rejects unknown legend characters', () => {
    expect(() => fromASCII({ id: 't', rows: ['x'] })).toThrow(/unknown tile char/);
  });
});

describe('map: coordinates', () => {
  it('maps cell centers to world coordinates and back', () => {
    const map = flatMap(4, 4, 1); // 4×4 is even → no central cell
    expect(mapHalfExtents(map)).toEqual([2, 2]);
    expect(cellToWorld(map, 1, 1)).toEqual([-0.5, -0.5]);
    expect(worldToCell(map, -0.5, -0.5)).toEqual([1, 1]);
    expect(cellToWorld(map, 0, 0)).toEqual([-1.5, -1.5]);
  });

  it('centers an odd-sized map at the origin', () => {
    const map = flatMap(3, 3, 1);
    expect(cellToWorld(map, 1, 1)).toEqual([0, 0]);
  });
});

describe('map: collision', () => {
  // 3×3 with a wall at the center cell (1,1) = world (0,0), spanning [-0.5,0.5]².
  const map = fromASCII({ id: 'wall', rows: ['...', '.#.', '...'] });

  it('reports solid tiles at world positions', () => {
    expect(isSolidAtWorld(map, 0, 0)).toBe(true); // wall center
    expect(isSolidAtWorld(map, -0.75, -0.75)).toBe(false); // floor corner
    expect(isSolidAtWorld(map, 999, 999)).toBe(true); // out of bounds
  });

  it('slides along the open axis when moving diagonally into a wall', () => {
    // from (-0.75,-0.75) move +1,+1: X lands on floor (1,0), Z would land on wall (1,1).
    expect(resolveMove(map, -0.75, -0.75, 1, 1)).toEqual([0.25, -0.75]);
  });

  it('cancels movement straight into a wall', () => {
    expect(resolveMove(map, -0.75, 0, 1, 0)).toEqual([-0.75, 0]);
  });

  it('reports terrain move cost (water slow, floor normal)', () => {
    const water = fromASCII({ id: 'w', rows: ['~', '.'] }); // water cell (0,0)=z-0.5, floor (0,1)=z+0.5
    expect(moveCostAtWorld(water, 0, -0.5)).toBe(2);
    expect(moveCostAtWorld(water, 0, 0.5)).toBe(1);
  });
});

describe('map: hash', () => {
  it('is deterministic and sensitive to the tile grid', () => {
    const a = fromASCII({ id: 'h', rows: ['.#', '..'] });
    const b = fromASCII({ id: 'h', rows: ['.#', '..'] });
    const c = fromASCII({ id: 'h', rows: ['..', '..'] });
    expect(mapHash(a)).toBe(mapHash(b));
    expect(mapHash(a)).not.toBe(mapHash(c));
  });
});

describe('World: map collision', () => {
  it('blocks a player from walking through a wall', () => {
    // Wall column at x cell 1 (world [-1,0)); player spawns west at (-1.5, 0).
    const map = fromASCII({
      id: 'wall-test',
      rows: ['.#..', '.#..', '.#..'],
      spawns: { players: [[-1.5, 0]] },
    });
    const w = new World({ seed: 1, map, enemyCount: 0, itemCount: 0 });
    // moveX=-1 at yaw 0 is +X (screen-left), toward the wall.
    const east = new Map<number, InputState>([[0, { moveX: -1, moveZ: 0, yaw: 0, sprint: false }]]);
    for (let i = 0; i < 60; i++) w.step(east);
    const x = w.snapshot().find((e) => e.id === 0)!.x;
    expect(x).toBeLessThan(-0.9); // never crossed the wall's west edge (-1.0)
    expect(x).toBeGreaterThan(-2.0); // still moved forward from -1.5
  });

  it('moves freely on an open map (regression)', () => {
    const w = new World({ seed: 1, enemyCount: 0, itemCount: 0 });
    const startZ = w.snapshot().find((e) => e.id === 0)!.z;
    for (let i = 0; i < 30; i++) w.step(forward);
    const endZ = w.snapshot().find((e) => e.id === 0)!.z;
    expect(endZ).toBeGreaterThan(startZ);
  });
});
