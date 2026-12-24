import { describe, expect, it } from 'vitest';
import { flatMap, fromASCII, TILE_FLOOR, TILE_WALL, TILE_WATER } from '../sim/map.ts';
import { GOWMAP_FORMAT, GOWMAP_VERSION } from '../sim/gowmap.ts';
import { MapDocument } from './document.ts';

describe('MapDocument', () => {
  it('creates a default flat document', () => {
    const doc = MapDocument.create();
    expect(doc.width).toBe(48);
    expect(doc.height).toBe(48);
    expect(doc.tileAt(0, 0)).toBe(TILE_FLOOR);
    expect(doc.manifest.id).toBe('flat-48');
    expect(doc.manifest.format).toBe(GOWMAP_FORMAT);
    expect(doc.manifest.version).toBe(GOWMAP_VERSION);
  });

  it('round-trips open/export through the .gowmap container', () => {
    const map = fromASCII({ id: 'rt', name: 'RT', rows: ['.#', '..'], seed: 7 });
    const doc = MapDocument.create(
      map,
      { format: GOWMAP_FORMAT, version: GOWMAP_VERSION, id: 'rt', name: 'RT' },
      'seed 7\n',
    );
    const rt = MapDocument.open(doc.export());
    expect(rt.width).toBe(2);
    expect(rt.height).toBe(2);
    expect(Array.from(rt.map.tiles)).toEqual(Array.from(map.tiles));
    expect(rt.manifest.id).toBe('rt');
    expect(rt.generationTxt).toBe('seed 7\n');
  });

  it('edits tiles within bounds and treats out-of-bounds as wall', () => {
    const doc = MapDocument.create(flatMap(4, 4));
    doc.setTile(1, 1, TILE_WALL);
    expect(doc.tileAt(1, 1)).toBe(TILE_WALL);
    expect(doc.tileAt(99, 99)).toBe(TILE_WALL); // out of bounds
    doc.setTile(99, 99, TILE_WATER); // ignored
    expect(doc.tileAt(99, 99)).toBe(TILE_WALL);
  });

  it('flood-fills a contiguous region', () => {
    const doc = MapDocument.create(flatMap(4, 4));
    const changed = doc.fill(0, 0, TILE_WALL);
    expect(changed).toBe(16); // whole open floor filled
    expect(doc.tileAt(0, 0)).toBe(TILE_WALL);
    expect(doc.tileAt(3, 3)).toBe(TILE_WALL);
  });
});
