import { describe, expect, it } from 'vitest';
import { sectorIdFor, sectorsNear } from './sector.ts';

describe('sector', () => {
  it('derives sector ids from coordinates', () => {
    expect(sectorIdFor(0, 0, 16)).toBe('0:0');
    expect(sectorIdFor(25, -25, 16)).toBe('1:-2');
    expect(sectorIdFor(-1, -1, 16)).toBe('-1:-1');
  });

  it('enumerates nearby sectors for shard sync', () => {
    const near = sectorsNear(0, 0, 16, 1);
    expect(near).toHaveLength(9);
    expect(near).toContain('0:0');
    expect(near).toContain('1:0');
    expect(near).toContain('-1:0');
    expect(near).toContain('0:1');
    expect(near).toContain('0:-1');
  });
});
