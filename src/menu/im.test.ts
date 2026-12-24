import { describe, expect, it } from 'vitest';
import { IM_FUNCTIONS, IM_TABS } from './im.ts';

describe('integrated menu registry (mod contract)', () => {
  it('exposes the six fixed tabs in order', () => {
    expect(IM_TABS.map((t) => t.id)).toEqual([
      'map',
      'action',
      'home',
      'items',
      'backpack',
      'settings',
    ]);
    for (const tab of IM_TABS) expect(tab.label.length).toBeGreaterThan(0);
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
      'Exit',
      'Calculator',
      'Console',
      'Select',
      'Expand',
    ]) {
      expect(labels, `missing function "${label}"`).toContain(label);
    }
  });

  it('closes the menu when the Exit function runs', () => {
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
