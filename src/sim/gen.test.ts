import { describe, expect, it } from 'vitest';
import { generateMap } from './gen.ts';
import { fromASCII, mapFromBytes, mapHash, mapToBytes, TILE_WATER } from './map.ts';

function waterCount(tiles: Uint8Array): number {
  let n = 0;
  for (const t of tiles) if (t === TILE_WATER) n++;
  return n;
}

describe('generateMap', () => {
  it('is deterministic for a fixed config', () => {
    const a = generateMap({ seed: 7, width: 64, height: 48 });
    const b = generateMap({ seed: 7, width: 64, height: 48 });
    expect(Array.from(a.tiles)).toEqual(Array.from(b.tiles));
  });

  it('produces only known tile ids and correct dimensions', () => {
    const m = generateMap({ seed: 3, width: 32, height: 32 });
    expect(m.width).toBe(32);
    expect(m.height).toBe(32);
    expect(m.tiles.length).toBe(32 * 32);
    for (const t of m.tiles) {
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(3);
    }
  });

  it('is sensitive to the seed', () => {
    const a = generateMap({ seed: 1, width: 64, height: 64 });
    const b = generateMap({ seed: 2, width: 64, height: 64 });
    expect(Array.from(a.tiles)).not.toEqual(Array.from(b.tiles));
  });

  it('raises the water area as waterLevel rises', () => {
    const low = generateMap({ seed: 5, width: 64, height: 64, waterLevel: 0.1 });
    const high = generateMap({ seed: 5, width: 64, height: 64, waterLevel: 0.8 });
    expect(waterCount(high.tiles)).toBeGreaterThan(waterCount(low.tiles));
  });
});

describe('map serialization (.gowmap payload)', () => {
  const map = fromASCII({
    id: 'rt',
    name: 'Round Trip',
    cellSize: 2,
    rows: ['..', '..'],
    spawns: { players: [[-1.5, 0]], enemies: [[1, 1]], items: [[0.5, -0.5]] },
    seed: 42,
  });

  it('round-trips tiles, dimensions, id, name, and spawns', () => {
    const rt = mapFromBytes(mapToBytes(map));
    expect(rt.width).toBe(map.width);
    expect(rt.height).toBe(map.height);
    expect(rt.cellSize).toBe(map.cellSize);
    expect(rt.id).toBe(map.id);
    expect(rt.name).toBe(map.name);
    expect(Array.from(rt.tiles)).toEqual(Array.from(map.tiles));
    expect(rt.spawns).toEqual(map.spawns);
  });

  it('preserves the map hash across serialization', () => {
    expect(mapHash(mapFromBytes(mapToBytes(map)))).toBe(mapHash(map));
  });

  it('produces identical bytes for an identical map', () => {
    const again = fromASCII({
      id: 'rt',
      name: 'Round Trip',
      cellSize: 2,
      rows: ['..', '..'],
      spawns: { players: [[-1.5, 0]], enemies: [[1, 1]], items: [[0.5, -0.5]] },
      seed: 42,
    });
    expect(mapToBytes(again)).toEqual(mapToBytes(map));
  });

  it('rejects bad magic and truncated input', () => {
    expect(() => mapFromBytes(new Uint8Array([1, 2, 3, 4, 5]))).toThrow(/bad magic/);
    const full = mapToBytes(map);
    expect(() => mapFromBytes(full.slice(0, 8))).toThrow(/truncated/);
  });
});
