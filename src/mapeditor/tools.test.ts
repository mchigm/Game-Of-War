import { describe, expect, it } from 'vitest';
import { TILE_COVER, TILE_FLOOR, TILE_WALL } from '../sim/map.ts';
import { defaultRegistry, ToolRegistry } from './tools.ts';

describe('ToolRegistry', () => {
  it('ships brush / eraser / eyedropper defaults', () => {
    const reg = defaultRegistry();
    expect(reg.ids()).toEqual(['brush', 'eraser', 'eyedropper']);
    expect(reg.has('brush')).toBe(true);
  });

  it('brush writes the selected tile, eraser writes floor, eyedropper picks', () => {
    const reg = defaultRegistry();
    expect(reg.get('brush')!.paint(TILE_WALL)).toBe(TILE_WALL);
    expect(reg.get('eraser')!.paint(TILE_WALL)).toBe(TILE_FLOOR);
    expect(reg.get('eyedropper')!.paint(TILE_WALL)).toBeNull();
  });

  it('accepts custom tools without touching the registry shape', () => {
    const reg = new ToolRegistry();
    reg.register({ id: 'cover-brush', name: 'Cover', paint: () => TILE_COVER });
    expect(reg.get('cover-brush')!.paint(TILE_FLOOR)).toBe(TILE_COVER);
    expect(reg.ids()).toEqual(['cover-brush']);
  });
});
