import { describe, expect, it } from 'vitest';
import { fromASCII } from './map.ts';
import {
  GOWMAP_FORMAT,
  GOWMAP_VERSION,
  mapFromJson,
  mapToJson,
  packGowmap,
  unpackGowmap,
  validateGowmap,
  type GowmapManifest,
} from './gowmap.ts';

function manifest(overrides: Partial<GowmapManifest> = {}): GowmapManifest {
  return {
    format: GOWMAP_FORMAT,
    version: GOWMAP_VERSION,
    id: 'sample',
    name: 'Sample',
    ...overrides,
  };
}

const map = fromASCII({
  id: 'sample',
  name: 'Sample',
  cellSize: 1,
  rows: ['.#~', '...', 'c..'],
  spawns: { players: [[-0.5, 0.5]], enemies: [[0.5, -0.5]] },
  seed: 9,
});

describe('gowmap: map.json tiles encoding', () => {
  it('encodes tile ids to a compact hex string and back', () => {
    const json = mapToJson(map);
    expect(json.tiles).toBe('013000200'); // . # ~ / . . . / c . .  → 0 1 3 / 0 0 0 / 2 0 0
    const rt = mapFromJson(json);
    expect(Array.from(rt.tiles)).toEqual(Array.from(map.tiles));
  });
});

describe('gowmap: pack/unpack round-trip', () => {
  it('preserves map, manifest, and generation.txt', () => {
    const bytes = packGowmap({ map, manifest: manifest(), generationTxt: 'seed 1337\nwater 0.25\n' });
    const a = unpackGowmap(bytes);
    expect(a.map.id).toBe('sample');
    expect(a.map.width).toBe(3);
    expect(a.map.height).toBe(3);
    expect(Array.from(a.map.tiles)).toEqual(Array.from(map.tiles));
    expect(a.map.spawns).toEqual(map.spawns);
    expect(a.manifest.format).toBe(GOWMAP_FORMAT);
    expect(a.manifest.version).toBe(GOWMAP_VERSION);
    expect(a.generationTxt).toBe('seed 1337\nwater 0.25\n');
  });

  it('omits generation.txt when absent', () => {
    const bytes = packGowmap({ map, manifest: manifest() });
    expect(unpackGowmap(bytes).generationTxt).toBeUndefined();
  });
});

describe('gowmap: validator', () => {
  it('accepts a well-formed archive', () => {
    const res = validateGowmap(packGowmap({ map, manifest: manifest() }));
    expect(res).toEqual({ ok: true, errors: [] });
  });

  it('rejects a wrong version', () => {
    const bytes = packGowmap({ map, manifest: manifest({ version: 2 }) });
    expect(validateGowmap(bytes).errors.join(' ')).toContain('version');
  });

  it('rejects an id mismatch between manifest and map', () => {
    const bytes = packGowmap({ map, manifest: manifest({ id: 'other' }) });
    expect(validateGowmap(bytes).errors.join(' ')).toContain('manifest.id');
  });

  it('rejects dimensions over the max', () => {
    const big = fromASCII({ id: 'sample', rows: ['.'.repeat(40000)] });
    const bytes = packGowmap({ map: big, manifest: manifest() });
    expect(validateGowmap(bytes).errors.join(' ')).toContain('exceeds');
  });

  it('rejects non-zip input', () => {
    const res = validateGowmap(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
    expect(res.ok).toBe(false);
    expect(res.errors.join(' ')).toContain('not a zip');
  });
});
