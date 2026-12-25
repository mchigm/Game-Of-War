import { describe, expect, it } from 'vitest';
import { SettingsRegistry, type SettingDef, type SettingValue } from './registry.ts';

interface FakeStore {
  saved: Record<string, SettingValue>;
  live: Record<string, SettingValue>;
}

function fakeSettings(): FakeStore {
  return {
    saved: {
      'view.invertX': false,
      'view.sensitivity.overall': 1,
      'items.afterSpecial': 'holster',
      'text.defaultDirectTarget': 1,
    },
    live: {
      'view.invertX': false,
      'view.sensitivity.overall': 1,
      'items.afterSpecial': 'holster',
      'text.defaultDirectTarget': 1,
    },
  };
}

function defs(store: FakeStore): SettingDef[] {
  const mk = (key: string, type: SettingDef['type'], opts?: { min?: number; max?: number; options?: string[] }): SettingDef => ({
    key,
    label: key,
    type,
    min: opts?.min,
    max: opts?.max,
    options: opts?.options,
    get: () => store.live[key]!,
    set: (v) => {
      let out = v;
      if (type === 'number') out = Math.min(opts?.max ?? Infinity, Math.max(opts?.min ?? -Infinity, Number(v)));
      if (type === 'boolean') out = v === true;
      store.live[key] = out;
      return out;
    },
    reset: () => {
      store.live[key] = store.saved[key]!;
    },
  });
  return [
    mk('view.invertX', 'boolean'),
    mk('view.sensitivity.overall', 'number', { min: 0.1, max: 3 }),
    mk('items.afterSpecial', 'enum', { options: ['holster', 'restore'] }),
    mk('text.defaultDirectTarget', 'number', { min: 0, max: 9 }),
  ];
}

describe('SettingsRegistry', () => {
  it('sets session-only overrides without touching saved values', () => {
    const store = fakeSettings();
    const reg = new SettingsRegistry(defs(store));
    const result = reg.set('view.invertX', 'true');
    expect(result).toEqual({ ok: true, value: true });
    expect(store.live['view.invertX']).toBe(true);
    expect(store.saved['view.invertX']).toBe(false); // never persisted
    expect(reg.overriddenKeys()).toEqual(['view.invertX']);
  });

  it('parses booleans, numbers and enums with validation + clamping', () => {
    const store = fakeSettings();
    const reg = new SettingsRegistry(defs(store));
    expect(reg.set('view.sensitivity.overall', '99')).toEqual({ ok: true, value: 3 });
    expect(reg.set('view.sensitivity.overall', 'not-a-number').ok).toBe(false);
    expect(reg.set('items.afterSpecial', 'restore')).toEqual({ ok: true, value: 'restore' });
    expect(reg.set('items.afterSpecial', 'bogus').ok).toBe(false);
    expect(reg.set('view.invertX', 'on')).toEqual({ ok: true, value: true });
    expect(reg.set('view.invertX', 'maybe').ok).toBe(false);
    expect(reg.set('text.defaultDirectTarget', '7')).toEqual({ ok: true, value: 7 });
    expect(reg.set('text.defaultDirectTarget', '42')).toEqual({ ok: true, value: 9 });
    expect(reg.set('nope', '1').ok).toBe(false);
  });

  it('unset restores one key; resetAll restores every override from saved values', () => {
    const store = fakeSettings();
    const reg = new SettingsRegistry(defs(store));
    reg.set('view.invertX', 'true');
    reg.set('view.sensitivity.overall', '2.5');
    expect(reg.overriddenKeys()).toEqual(['view.invertX', 'view.sensitivity.overall']);
    reg.unset('view.invertX');
    expect(store.live['view.invertX']).toBe(false);
    expect(reg.overriddenKeys()).toEqual(['view.sensitivity.overall']);
    expect(reg.resetAll()).toBe(1);
    expect(reg.overriddenKeys()).toEqual([]);
    expect(store.live['view.sensitivity.overall']).toBe(1);
    expect(reg.resetAll()).toBe(0);
  });

  it('lists keys with a filter and reports values', () => {
    const store = fakeSettings();
    const reg = new SettingsRegistry(defs(store));
    expect(reg.keys('view.')).toEqual(['view.invertX', 'view.sensitivity.overall']);
    expect(reg.keys('items')).toEqual(['items.afterSpecial']);
    expect(reg.get('items.afterSpecial')).toBe('holster');
    expect(reg.get('missing')).toBeUndefined();
  });

  it('setting the same key twice keeps one override entry', () => {
    const store = fakeSettings();
    const reg = new SettingsRegistry(defs(store));
    reg.set('view.invertX', 'true');
    reg.set('view.invertX', 'false');
    expect(reg.overriddenKeys()).toEqual(['view.invertX']);
    expect(store.live['view.invertX']).toBe(false);
  });
});
