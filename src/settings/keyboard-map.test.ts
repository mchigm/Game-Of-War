import { describe, expect, it } from 'vitest';
import {
  ACTION_LABELS,
  ARROW_BLOCK,
  buildCodeToActions,
  isTouchDevice,
  KEYBOARD_ROWS,
} from './keyboard-map.ts';
import { DEFAULT_KEYBINDINGS, type Keybindings } from '../settings.ts';

describe('keyboard map (pure)', () => {
  it('lays out a non-empty keyboard with only unique valid codes', () => {
    const codes = [...KEYBOARD_ROWS.flat(), ...ARROW_BLOCK.flat()];
    expect(codes.length).toBeGreaterThan(40);
    expect(new Set(codes).size).toBe(codes.length); // no duplicate physical keys
    for (const c of codes) expect(c.length).toBeGreaterThan(0);
  });

  it('covers every default binding on the map', () => {
    const codes = new Set([...KEYBOARD_ROWS.flat(), ...ARROW_BLOCK.flat()]);
    for (const code of Object.values(DEFAULT_KEYBINDINGS)) {
      expect(codes.has(code), `key "${code}" missing from the map`).toBe(true);
    }
  });

  it('builds the code → actions reverse map', () => {
    const b: Keybindings = { ...DEFAULT_KEYBINDINGS, forward: 'ArrowUp', lookUp: 'ArrowUp' };
    const map = buildCodeToActions(b);
    expect(map.get('KeyW')).toBeUndefined();
    expect(map.get('ArrowUp')).toEqual(['forward', 'lookUp']);
  });

  it('labels every action', () => {
    for (const action of Object.keys(DEFAULT_KEYBINDINGS)) {
      expect(ACTION_LABELS[action as keyof Keybindings]).toBeTruthy();
    }
  });

  it('detects touch vs PC from a probe', () => {
    expect(isTouchDevice({ maxTouchPoints: 0, pointerFine: true })).toBe(false);
    expect(isTouchDevice({ maxTouchPoints: 5, pointerFine: false })).toBe(true);
    expect(isTouchDevice({ maxTouchPoints: 5, pointerFine: true })).toBe(false); // touch laptop w/ mouse
  });
});
