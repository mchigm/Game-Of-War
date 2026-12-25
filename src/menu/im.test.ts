import { describe, expect, it } from 'vitest';
import { BACKPACK_HOLD_MS, backpackHoldFraction, IM_FUNCTIONS, IM_TABS } from './im.ts';

describe('integrated menu registry (mod contract)', () => {
  it('exposes the six fixed tabs in order, with the Cosmetics tab (not Backpack)', () => {
    expect(IM_TABS.map((t) => t.id)).toEqual([
      'map',
      'action',
      'home',
      'items',
      'cosmetics',
      'settings',
    ]);
    expect(IM_TABS.find((t) => t.id === 'cosmetics')?.label).toBe('Cosmetics');
    for (const tab of IM_TABS) expect(tab.label.length).toBeGreaterThan(0);
  });

  it('requires a 3.0 s press-and-hold to open the backpack', () => {
    expect(BACKPACK_HOLD_MS).toBe(3000);
    expect(backpackHoldFraction(-100)).toBe(0);
    expect(backpackHoldFraction(0)).toBe(0);
    expect(backpackHoldFraction(1500)).toBe(0.5);
    expect(backpackHoldFraction(2999)).toBeLessThan(1);
    expect(backpackHoldFraction(3000)).toBe(1);
    expect(backpackHoldFraction(9000)).toBe(1);
    expect(backpackHoldFraction(Number.NaN)).toBe(0);
  });

  it('exposes exactly ten functions with unique ids and labels', () => {
    expect(IM_FUNCTIONS).toHaveLength(10);
    const ids = IM_FUNCTIONS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const fn of IM_FUNCTIONS) expect(fn.label.length).toBeGreaterThan(0);
  });

  it('includes the six named functions', () => {
    const labels = IM_FUNCTIONS.map((f) => f.label);
    for (const label of [
      'Select/Deselect ALL',
      'Quit game',
      'Calculator',
      'Console',
      'Select',
      'Expand',
    ]) {
      expect(labels, `missing function "${label}"`).toContain(label);
    }
  });

  it('closes the menu when the Quit game function runs', () => {
    const exit = IM_FUNCTIONS.find((f) => f.id === 'exit');
    expect(exit).toBeDefined();
    let closed = false;
    exit!.handlers['*']?.({ id: 'map', label: 'Map' }, {
      status: () => undefined,
      close: () => {
        closed = true;
      },
    });
    expect(closed).toBe(true);
  });
});
