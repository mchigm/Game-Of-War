import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unpackGowmap } from './gowmap.ts';
import { World } from './world.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const demoPath = join(root, 'public', 'maps', 'demo.gowmap');

describe('demo map', () => {
  it('exists and unpacks to a 14x14 map with authored spawns', () => {
    expect(existsSync(demoPath)).toBe(true);
    const { map } = unpackGowmap(new Uint8Array(readFileSync(demoPath)));
    expect(map.width).toBe(14);
    expect(map.height).toBe(14);
    expect(map.id).toBe('demo');
    expect(map.spawns?.players?.length).toBeGreaterThan(0);
  });

  it('runs single-player with zero enemies and authored items', () => {
    const { map } = unpackGowmap(new Uint8Array(readFileSync(demoPath)));
    const w = new World({ seed: 42, map, playerCount: 1, enemyCount: 0, itemCount: 6 });
    const kinds = w.snapshot().map((e) => e.kind);
    expect(kinds.filter((k) => k === 'player').length).toBe(1);
    expect(kinds.filter((k) => k === 'enemy').length).toBe(0);
    expect(kinds.filter((k) => k === 'item').length).toBe(6);
  });
});
