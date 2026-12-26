import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TILE_COVER, TILE_FLOOR, TILE_WALL, TILE_WATER } from './map.ts';
import { loadLdtkMap, type LdtkImportResult } from './ldtk.ts';

const fixturePath = fileURLToPath(new URL('./fixtures/sample.ldtk.json', import.meta.url));
const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as unknown;

function miniProject(overrides: Record<string, unknown>): unknown {
  return {
    levels: [
      {
        identifier: 'mini',
        uid: 1,
        layerInstances: [
          {
            __identifier: 'tiles',
            __type: 'IntGrid',
            __cWid: 2,
            __cHei: 2,
            intGridCsv: [0, 0, 0, 0],
          },
          { __identifier: 'Entities', __type: 'Entities', entityInstances: [] },
        ],
        fieldInstances: [],
        ...overrides,
      },
    ],
  };
}

describe('ldtk: loadLdtkMap (fixture)', () => {
  it('imports the IntGrid layer and maps values through the default table', () => {
    const { map } = loadLdtkMap(fixture);
    expect(map.width).toBe(4);
    expect(map.height).toBe(4);
    expect(map.cellSize).toBe(1);
    // Row 0 = LDtk top row: [0,1,0,0].
    expect(map.tiles[0]).toBe(TILE_FLOOR);
    expect(map.tiles[1]).toBe(TILE_WALL);
    // Row 1: cover at col 2 (index 1*4+2 = 6).
    expect(map.tiles[6]).toBe(TILE_COVER);
    // Row 2: water at col 3 (index 2*4+3 = 11).
    expect(map.tiles[11]).toBe(TILE_WATER);
  });

  it('reads entities through __grid and orders players row-major', () => {
    const { map } = loadLdtkMap(fixture);
    // cellToWorld on a 4×4/cellSize-1 map: (0,0) → (-1.5,-1.5), (3,3) → (1.5,1.5).
    expect(map.spawns?.players).toEqual([
      [-1.5, -1.5],
      [1.5, 1.5],
    ]);
    // Enemy at (1,2) → (-0.5, 0.5); item at (3,2) → (1.5, 0.5).
    expect(map.spawns?.enemies).toEqual([[-0.5, 0.5]]);
    expect(map.spawns?.items).toEqual([[1.5, 0.5]]);
  });

  it('carries level id/name, seed, and the camera setting into the manifest', () => {
    const { map, manifest } = loadLdtkMap(fixture);
    expect(map.seed).toBe(42);
    expect(manifest.id).toBe('import-fixture');
    expect(manifest.name).toBe('import-fixture');
    expect(manifest.format).toBe('gowmap');
    expect(manifest.version).toBe(1);
    expect(manifest.generation).toEqual({ seed: 42, width: 4, height: 4, slices: 1 });
    expect(manifest.settings?.camera?.firstPersonOnly).toBe(false);
  });

  it('emits no warnings for the valid fixture', () => {
    expect(loadLdtkMap(fixture).warnings).toEqual([]);
  });
});

describe('ldtk: loadLdtkMap (errors)', () => {
  it('rejects unknown IntGrid values with a clear cell location', () => {
    const json = miniProject({});
    (json as { levels: Array<{ layerInstances: Array<{ intGridCsv: number[] }> }> }).levels[0]!
      .layerInstances[0]!.intGridCsv = [0, 9, 0, 0];
    expect(() => loadLdtkMap(json)).toThrow(/unknown IntGrid value 9 at cell \(1, 0\)/);
  });

  it('rejects a missing named IntGrid layer', () => {
    const json = { levels: [{ identifier: 'x', layerInstances: [{ __identifier: 'other', __type: 'IntGrid' }] }] };
    expect(() => loadLdtkMap(json)).toThrow(/IntGrid layer "tiles" not found/);
  });

  it('requires a level selector when the project has multiple levels', () => {
    const json = {
      levels: [
        { identifier: 'a', layerInstances: [] },
        { identifier: 'b', layerInstances: [] },
      ],
    };
    expect(() => loadLdtkMap(json)).toThrow(/multiple levels/);
    // A selector resolves it (even before layer validation).
    expect(() => loadLdtkMap(json, { level: 'b' })).toThrow(/IntGrid layer "tiles" not found/);
  });
});

describe('ldtk: loadLdtkMap (warnings)', () => {
  it('warns when a player spawn sits on a wall but still imports', () => {
    const json = miniProject({
      layerInstances: [
        {
          __identifier: 'tiles',
          __type: 'IntGrid',
          __cWid: 2,
          __cHei: 2,
          intGridCsv: [1, 0, 0, 0], // wall at (0,0)
        },
        {
          __identifier: 'Entities',
          __type: 'Entities',
          entityInstances: [{ __identifier: 'PlayerSpawn', iid: 'p1', __grid: [0, 0] }],
        },
      ],
    });
    const result: LdtkImportResult = loadLdtkMap(json);
    expect(result.warnings).toEqual(['player spawn "PlayerSpawn" at (0, 0) is on wall, not floor']);
    expect(result.map.spawns?.players).toEqual([[-0.5, -0.5]]); // still imported
  });

  it('warns and skips an entity without __grid', () => {
    const json = miniProject({
      layerInstances: [
        { __identifier: 'tiles', __type: 'IntGrid', __cWid: 2, __cHei: 2, intGridCsv: [0, 0, 0, 0] },
        {
          __identifier: 'Entities',
          __type: 'Entities',
          entityInstances: [{ __identifier: 'EnemySpawn', iid: 'e1', px: [8, 8] }],
        },
      ],
    });
    const result = loadLdtkMap(json);
    expect(result.warnings).toEqual(['entity "EnemySpawn" has no __grid — skipped']);
    expect(result.map.spawns?.enemies).toEqual([]);
  });
});

describe('ldtk: 0 = LDtk "empty" semantics', () => {
  it('defaults empty (0) cells to floor', () => {
    const { map } = loadLdtkMap(miniProject({}));
    expect(Array.from(map.tiles)).toEqual([TILE_FLOOR, TILE_FLOOR, TILE_FLOOR, TILE_FLOOR]);
  });

  it('honours an override valueMap (shifted table, 0 unmapped → error)', () => {
    const json = miniProject({});
    const grid = (json as { levels: Array<{ layerInstances: Array<{ intGridCsv: number[] }> }> }).levels[0]!
      .layerInstances[0]!;
    grid.intGridCsv = [0, 1, 2, 3];
    // No 0 in the map → the "empty" cell is rejected, forcing an explicit choice.
    expect(() => loadLdtkMap(json, { valueMap: { 1: TILE_WALL, 2: TILE_COVER, 3: TILE_WATER } })).toThrow(
      /unknown IntGrid value 0 at cell \(0, 0\)/,
    );
    // Including 0 → floor makes it importable.
    const { map } = loadLdtkMap(json, {
      valueMap: { 0: TILE_FLOOR, 1: TILE_WALL, 2: TILE_COVER, 3: TILE_WATER },
    });
    expect(Array.from(map.tiles)).toEqual([TILE_FLOOR, TILE_WALL, TILE_COVER, TILE_WATER]);
  });
});
