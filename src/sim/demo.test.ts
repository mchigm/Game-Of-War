import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { unpackGowmap } from './gowmap.ts';
import { isSolidAtWorld, tileAt, TILE_COVER, TILE_FLOOR, TILE_WALL, TILE_WATER, worldToCell } from './map.ts';
import { World } from './world.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const demoPath = join(root, 'public', 'maps', 'demo.gowmap');

/**
 * The demo map is the feature showcase: it must demonstrate EVERY implemented
 * map-making feature. When you add a feature, regenerate the map
 * (`pnpm map:demo`) and extend these assertions so the map cannot go stale.
 */
const archive = () => unpackGowmap(new Uint8Array(readFileSync(demoPath)));

describe('demo map (demonstrates every implemented map feature)', () => {
  it('exists, unpacks, and carries the full manifest surface', () => {
    expect(existsSync(demoPath), 'demo.gowmap missing — run `pnpm map:demo`').toBe(true);
    const { map, manifest, generationTxt } = archive();
    expect(map.id).toBe('demo');
    expect(map.width).toBe(16);
    expect(map.height).toBe(16);
    expect(map.cellSize).toBe(1);
    expect(map.seed).toBe(42);
    expect(manifest.format).toBe('gowmap');
    expect(manifest.version).toBe(1);
    expect(manifest.id).toBe(map.id);
    expect(manifest.name?.length).toBeGreaterThan(0);
    expect(manifest.author?.length).toBeGreaterThan(0);
    expect(manifest.createdAt).toBeTruthy();
    expect(manifest.generation?.seed).toBe(map.seed);
    expect(manifest.generation?.slices).toBe(1);
    expect(manifest.packs).toEqual({ modelpacks: [], resourcepacks: [], behaviorpacks: [] });
    expect(manifest.extensions).toBeDefined();
    expect(generationTxt, 'generation.txt missing').toBeTruthy();
  });

  it('demonstrates every implemented tile kind', () => {
    const { map } = archive();
    const kinds = new Set(map.tiles);
    for (const id of [TILE_FLOOR, TILE_WALL, TILE_COVER, TILE_WATER]) {
      expect(kinds.has(id), `demo map is missing tile kind ${id} — extend it and run \`pnpm map:demo\``).toBe(true);
    }
  });

  it('authors spawns on walkable cells — 4 player slots, enemies, items', () => {
    const { map } = archive();
    const players = map.spawns?.players ?? [];
    const enemies = map.spawns?.enemies ?? [];
    const items = map.spawns?.items ?? [];
    expect(players.length, 'at least 4 authored player spawns').toBeGreaterThanOrEqual(4);
    for (const [x, z] of players) {
      expect(isSolidAtWorld(map, x, z)).toBe(false);
      const [cx, cy] = worldToCell(map, x, z);
      expect(tileAt(map, cx, cy), 'player spawns must be on floor').toBe(TILE_FLOOR);
    }
    expect(enemies.length, 'at least 2 authored enemy spawns').toBeGreaterThanOrEqual(2);
    expect(items.length, 'at least 4 authored item spawns').toBeGreaterThanOrEqual(4);
    for (const [x, z] of [...enemies, ...items]) {
      expect(isSolidAtWorld(map, x, z), `spawn (${x}, ${z}) is inside a solid tile`).toBe(false);
    }
  });

  it('runs a 4-player world from the authored spawns', () => {
    const { map } = archive();
    const w = new World({ seed: 42, map, playerCount: 4, enemyCount: 4, itemCount: 6 });
    const kinds = w.snapshot().map((e) => e.kind);
    expect(kinds.filter((k) => k === 'player').length).toBe(4);
    expect(kinds.filter((k) => k === 'enemy').length).toBe(4);
    expect(kinds.filter((k) => k === 'item').length).toBe(6);
  });

  it('declares the map camera setting (firstPersonOnly: false — 3rd person stays usable)', () => {
    const { manifest } = archive();
    expect(manifest.settings?.camera?.firstPersonOnly).toBe(false);
  });
});

describe('sample map (map settings showcase)', () => {
  const samplePath = join(root, 'public', 'maps', 'sample.gowmap');

  it('locks the camera to first person via the manifest setting', () => {
    expect(existsSync(samplePath), 'sample.gowmap missing — run `pnpm map:pack sample`').toBe(true);
    const { manifest } = unpackGowmap(new Uint8Array(readFileSync(samplePath)));
    expect(manifest.settings?.camera?.firstPersonOnly).toBe(true);
  });
});
