import { describe, expect, it } from 'vitest';
import {
  clampFactor,
  DEFAULT_CONTROL_SETTINGS,
  DEFAULT_DEBUG_SETTINGS,
  DEFAULT_IM_SETTINGS,
  DEFAULT_ITEM_SETTINGS,
  DEFAULT_KEYBINDINGS,
  DEFAULT_MOVEMENT_SETTINGS,
  DEFAULT_QUICK_TOGGLES,
  DEFAULT_TEXT_SETTINGS,
  DEFAULT_VIEW_SETTINGS,
  keyLabel,
  loadControlSettings,
  loadDebugSettings,
  loadImSettings,
  loadItemSettings,
  loadKeybindings,
  loadMovementSettings,
  loadQuickToggles,
  loadTextSettings,
  loadViewSettings,
  QUICK_TOGGLE_IDS,
  QUICK_TOGGLE_LABELS,
  sanitizeControlSettings,
  sanitizeDebugSettings,
  sanitizeImSettings,
  sanitizeItemSettings,
  sanitizeKeybindings,
  sanitizeMovementSettings,
  sanitizeQuickToggles,
  sanitizeTextSettings,
  sanitizeViewSettings,
} from './settings.ts';

describe('view settings', () => {
  it('defaults to no inversion and unity sensitivity', () => {
    expect(DEFAULT_VIEW_SETTINGS.invertX).toBe(false);
    expect(DEFAULT_VIEW_SETTINGS.invertY).toBe(false);
    for (const key of ['overall', 'up', 'down', 'left', 'right'] as const) {
      expect(DEFAULT_VIEW_SETTINGS.sensitivity[key]).toBe(1);
    }
  });

  it('clamps sensitivity factors into range', () => {
    expect(clampFactor(99)).toBe(3);
    expect(clampFactor(0.001)).toBe(0.1);
    expect(clampFactor(Number.NaN)).toBe(1);
    expect(clampFactor(1.5)).toBe(1.5);
  });

  it('sanitizes partial/corrupted data', () => {
    const s = sanitizeViewSettings({ invertX: true, sensitivity: { left: 99, overall: 'x' } });
    expect(s.invertX).toBe(true);
    expect(s.invertY).toBe(false);
    expect(s.sensitivity.left).toBe(3);
    expect(s.sensitivity.overall).toBe(1);
    expect(s.sensitivity.down).toBe(1);
  });

  it('loads defaults when storage is missing or broken, values when valid', () => {
    const denied = { getItem: () => { throw new Error('denied'); }, setItem: () => undefined } as unknown as Storage;
    expect(loadViewSettings(denied).sensitivity.overall).toBe(1);
    const corrupt = { getItem: () => '{nope', setItem: () => undefined } as unknown as Storage;
    expect(loadViewSettings(corrupt).invertX).toBe(false);
    const valid = {
      getItem: () => JSON.stringify({ invertX: true, sensitivity: { up: 2 } }),
      setItem: () => undefined,
    } as unknown as Storage;
    const loaded = loadViewSettings(valid);
    expect(loaded.invertX).toBe(true);
    expect(loaded.sensitivity.up).toBe(2);
    expect(loaded.sensitivity.overall).toBe(1);
  });
});

describe('keybindings + IM settings', () => {
  it('defaults to the standard WASD/arrows/V scheme', () => {
    expect(DEFAULT_KEYBINDINGS).toEqual({
      forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft',
      lookUp: 'ArrowUp', lookDown: 'ArrowDown', lookLeft: 'ArrowLeft', lookRight: 'ArrowRight',
      lean: 'KeyE', camera: 'KeyV',
      itemDraw: 'KeyQ', itemCycle: 'Tab', itemSpecial: 'Space',
    });
    expect(DEFAULT_IM_SETTINGS.defaultTab).toBe('home');
  });

  it('sanitizes keybindings: bad values fall back per key', () => {
    const s = sanitizeKeybindings({ forward: '', left: 'KeyZ', sprint: 42 });
    expect(s.left).toBe('KeyZ');
    expect(s.forward).toBe('KeyW');
    expect(s.sprint).toBe('ShiftLeft');
    expect(s.camera).toBe('KeyV');
    expect(sanitizeImSettings({ defaultTab: 'items' }).defaultTab).toBe('items');
    expect(sanitizeImSettings({ defaultTab: '' }).defaultTab).toBe('home');
  });

  it('loads defaults when storage is broken, values when valid', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => undefined } as unknown as Storage;
    expect(loadKeybindings(broken).lean).toBe('KeyE');
    expect(loadImSettings(broken).defaultTab).toBe('home');
    const valid = {
      getItem: () => JSON.stringify({ lookUp: 'KeyI' }),
      setItem: () => undefined,
    } as unknown as Storage;
    expect(loadKeybindings(valid).lookUp).toBe('KeyI');
  });

  it('formats key labels for display', () => {
    expect(keyLabel('KeyW')).toBe('W');
    expect(keyLabel('ArrowUp')).toBe('↑');
    expect(keyLabel('ShiftLeft')).toBe('Shift');
    expect(keyLabel('Space')).toBe('Space');
  });
});

describe('item settings', () => {
  it('defaults to holstering after the special', () => {
    expect(DEFAULT_ITEM_SETTINGS.afterSpecial).toBe('holster');
  });
  it('sanitizes unknown after-special values to holster', () => {
    expect(sanitizeItemSettings({ afterSpecial: 'restore' }).afterSpecial).toBe('restore');
    expect(sanitizeItemSettings({ afterSpecial: 'bogus' }).afterSpecial).toBe('holster');
    expect(sanitizeItemSettings(null).afterSpecial).toBe('holster');
  });

  it('loads defaults when storage is broken, values when valid', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => undefined } as unknown as Storage;
    expect(loadItemSettings(broken).afterSpecial).toBe('holster');
    const valid = {
      getItem: () => JSON.stringify({ afterSpecial: 'restore' }),
      setItem: () => undefined,
    } as unknown as Storage;
    expect(loadItemSettings(valid).afterSpecial).toBe('restore');
  });
});

describe('control settings', () => {
  it('defaults to a 250 ms double-tap window and 0.4× tip-walk speed', () => {
    expect(DEFAULT_CONTROL_SETTINGS.doubleTapWindowMs).toBe(250);
    expect(DEFAULT_CONTROL_SETTINGS.tiptoeSpeed).toBe(0.4);
  });

  it('sanitizes out-of-range values', () => {
    const s = sanitizeControlSettings({ doubleTapWindowMs: 5000, tiptoeSpeed: -1 });
    expect(s.doubleTapWindowMs).toBe(600);
    expect(s.tiptoeSpeed).toBe(0.1);
    expect(sanitizeControlSettings({}).doubleTapWindowMs).toBe(250);
  });

  it('loads defaults when storage is broken, values when valid', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => undefined } as unknown as Storage;
    expect(loadControlSettings(broken).tiptoeSpeed).toBe(0.4);
    const valid = {
      getItem: () => JSON.stringify({ doubleTapWindowMs: 300, tiptoeSpeed: 0.25 }),
      setItem: () => undefined,
    } as unknown as Storage;
    const loaded = loadControlSettings(valid);
    expect(loaded.doubleTapWindowMs).toBe(300);
    expect(loaded.tiptoeSpeed).toBe(0.25);
  });
});

describe('debug settings', () => {
  it('defaults to no debug overlays', () => {
    expect(DEFAULT_DEBUG_SETTINGS.showCollision).toBe(false);
    expect(sanitizeDebugSettings({ showCollision: true }).showCollision).toBe(true);
    expect(sanitizeDebugSettings({ showCollision: 'yes' }).showCollision).toBe(false);
  });

  it('loads defaults when storage is broken, values when valid', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => undefined } as unknown as Storage;
    expect(loadDebugSettings(broken).showCollision).toBe(false);
    const valid = {
      getItem: () => JSON.stringify({ showCollision: true }),
      setItem: () => undefined,
    } as unknown as Storage;
    expect(loadDebugSettings(valid).showCollision).toBe(true);
  });
});

describe('movement settings', () => {
  it('defaults to no inversion and unity per-key speed', () => {
    expect(DEFAULT_MOVEMENT_SETTINGS.invertStrafe).toBe(false);
    expect(DEFAULT_MOVEMENT_SETTINGS.invertForwardBack).toBe(false);
    for (const key of ['overall', 'forward', 'back', 'left', 'right'] as const) {
      expect(DEFAULT_MOVEMENT_SETTINGS.sensitivity[key]).toBe(1);
    }
  });

  it('sanitizes partial/corrupted data', () => {
    const s = sanitizeMovementSettings({ invertStrafe: true, sensitivity: { right: -5, back: 'y' } });
    expect(s.invertStrafe).toBe(true);
    expect(s.invertForwardBack).toBe(false);
    expect(s.sensitivity.right).toBe(0.1);
    expect(s.sensitivity.back).toBe(1);
    expect(s.sensitivity.overall).toBe(1);
  });

  it('loads defaults when storage is broken, values when valid', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => undefined } as unknown as Storage;
    expect(loadMovementSettings(broken).invertForwardBack).toBe(false);
    const valid = {
      getItem: () => JSON.stringify({ invertForwardBack: true, sensitivity: { forward: 1.5 } }),
      setItem: () => undefined,
    } as unknown as Storage;
    const loaded = loadMovementSettings(valid);
    expect(loaded.invertForwardBack).toBe(true);
    expect(loaded.sensitivity.forward).toBe(1.5);
  });
});

describe('text settings', () => {
  it('defaults to public chat with direct target player 1', () => {
    expect(DEFAULT_TEXT_SETTINGS).toEqual({ defaultTarget: 'public', defaultDirectTarget: 1 });
  });

  it('sanitizes target and clamps the direct player slot', () => {
    expect(sanitizeTextSettings({ defaultTarget: 'direct', defaultDirectTarget: 7 })).toEqual({
      defaultTarget: 'direct',
      defaultDirectTarget: 7,
    });
    expect(sanitizeTextSettings({ defaultTarget: 'bogus' }).defaultTarget).toBe('public');
    expect(sanitizeTextSettings({ defaultDirectTarget: 99 }).defaultDirectTarget).toBe(9);
    expect(sanitizeTextSettings({ defaultDirectTarget: -5 }).defaultDirectTarget).toBe(0);
    expect(sanitizeTextSettings({ defaultDirectTarget: 'x' }).defaultDirectTarget).toBe(1);
  });

  it('loads defaults when storage is broken, values when valid', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => undefined } as unknown as Storage;
    expect(loadTextSettings(broken).defaultTarget).toBe('public');
    const valid = {
      getItem: () => JSON.stringify({ defaultTarget: 'direct', defaultDirectTarget: 3 }),
      setItem: () => undefined,
    } as unknown as Storage;
    expect(loadTextSettings(valid)).toEqual({ defaultTarget: 'direct', defaultDirectTarget: 3 });
  });
});

describe('quick toggles', () => {
  it('defaults to every quick toggle disabled (null)', () => {
    expect(Object.values(DEFAULT_QUICK_TOGGLES).every((v) => v === null)).toBe(true);
    expect(QUICK_TOGGLE_IDS).toHaveLength(5);
    expect(QUICK_TOGGLE_LABELS.text).toContain('Text');
  });

  it('sanitizes: known string codes kept, garbage dropped', () => {
    const s = sanitizeQuickToggles({ text: 'Digit2', musicMute: 'KeyM', bogus: 'x', text2: 42 });
    expect(s.text).toBe('Digit2');
    expect(s.musicMute).toBe('KeyM');
    expect(s.musicNext).toBeNull();
  });

  it('loads defaults when storage is broken, values when valid', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => undefined } as unknown as Storage;
    expect(loadQuickToggles(broken).text).toBeNull();
    const valid = {
      getItem: () => JSON.stringify({ text: 'KeyT' }),
      setItem: () => undefined,
    } as unknown as Storage;
    expect(loadQuickToggles(valid).text).toBe('KeyT');
    expect(loadQuickToggles(valid).musicAdd).toBeNull();
  });
});
