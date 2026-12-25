/**
 * View-control settings: invert axes + per-direction sensitivity multipliers.
 * Effective turn rate (rad/s) = base rate × `overall` × the direction's own
 * multiplier. Persisted in localStorage — local-only, never sent anywhere
 * ("no telemetry"). Sanitized on load so a corrupted value can't break input.
 */

export interface ViewSensitivity {
  /** Multiplier applied to every direction (0.1–3). */
  overall: number;
  up: number;
  down: number;
  left: number;
  right: number;
}

export interface ViewSettings {
  /** Swap left/right view turning. */
  invertX: boolean;
  /** Swap up/down view turning. */
  invertY: boolean;
  sensitivity: ViewSensitivity;
}

export const DEFAULT_VIEW_SETTINGS: ViewSettings = {
  invertX: false,
  invertY: false,
  sensitivity: { overall: 1, up: 1, down: 1, left: 1, right: 1 },
};

export const SENSITIVITY_MIN = 0.1;
export const SENSITIVITY_MAX = 3;

/** Clamp a sensitivity multiplier into the valid range (defaults to 1 when invalid). */
export function clampFactor(v: number): number {
  if (!Number.isFinite(v)) return 1;
  return Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, v));
}

/** Coerce untrusted data (localStorage/JSON) into a valid ViewSettings. */
export function sanitizeViewSettings(raw: unknown): ViewSettings {
  const r = (raw ?? {}) as Partial<ViewSettings>;
  const sens = (r.sensitivity ?? {}) as Partial<ViewSensitivity>;
  return {
    invertX: r.invertX === true,
    invertY: r.invertY === true,
    sensitivity: {
      overall: clampFactor(Number(sens.overall) || 1),
      up: clampFactor(Number(sens.up) || 1),
      down: clampFactor(Number(sens.down) || 1),
      left: clampFactor(Number(sens.left) || 1),
      right: clampFactor(Number(sens.right) || 1),
    },
  };
}

const STORAGE_KEY = 'netinfantry.viewSettings';

export function loadViewSettings(storage: Storage = window.localStorage): ViewSettings {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw) return sanitizeViewSettings(JSON.parse(raw) as unknown);
  } catch {
    // corrupted/blocked storage → defaults
  }
  return { ...DEFAULT_VIEW_SETTINGS, sensitivity: { ...DEFAULT_VIEW_SETTINGS.sensitivity } };
}

export function saveViewSettings(settings: ViewSettings, storage: Storage = window.localStorage): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // storage full/blocked — settings stay session-only
  }
}

// ---------------------------------------------------------------------------
// Movement (control) settings — the same shape as the view settings: invert
// options per axis plus per-key speed multipliers. Effective speed (world
// units/s) = tuning base speed × overall × the pressed key's multiplier.
// ---------------------------------------------------------------------------

export interface MovementSensitivity {
  /** Multiplier applied to every direction (0.1–3). */
  overall: number;
  forward: number;
  back: number;
  left: number;
  right: number;
}

export interface MovementSettings {
  /** Swap A/D strafing. */
  invertStrafe: boolean;
  /** Swap W/S forward/back. */
  invertForwardBack: boolean;
  sensitivity: MovementSensitivity;
}

export const DEFAULT_MOVEMENT_SETTINGS: MovementSettings = {
  invertStrafe: false,
  invertForwardBack: false,
  sensitivity: { overall: 1, forward: 1, back: 1, left: 1, right: 1 },
};

/** Coerce untrusted data into a valid MovementSettings. */
export function sanitizeMovementSettings(raw: unknown): MovementSettings {
  const r = (raw ?? {}) as Partial<MovementSettings>;
  const sens = (r.sensitivity ?? {}) as Partial<MovementSensitivity>;
  return {
    invertStrafe: r.invertStrafe === true,
    invertForwardBack: r.invertForwardBack === true,
    sensitivity: {
      overall: clampFactor(Number(sens.overall) || 1),
      forward: clampFactor(Number(sens.forward) || 1),
      back: clampFactor(Number(sens.back) || 1),
      left: clampFactor(Number(sens.left) || 1),
      right: clampFactor(Number(sens.right) || 1),
    },
  };
}

const MOVEMENT_STORAGE_KEY = 'netinfantry.movementSettings';

export function loadMovementSettings(storage: Storage = window.localStorage): MovementSettings {
  try {
    const raw = storage.getItem(MOVEMENT_STORAGE_KEY);
    if (raw) return sanitizeMovementSettings(JSON.parse(raw) as unknown);
  } catch {
    // corrupted/blocked storage → defaults
  }
  return { ...DEFAULT_MOVEMENT_SETTINGS, sensitivity: { ...DEFAULT_MOVEMENT_SETTINGS.sensitivity } };
}

export function saveMovementSettings(settings: MovementSettings, storage: Storage = window.localStorage): void {
  try {
    storage.setItem(MOVEMENT_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // storage full/blocked — settings stay session-only
  }
}

// ---------------------------------------------------------------------------
// Keybindings — keyboard actions stored as KeyboardEvent.code values
// (e.g. 'KeyW', 'ArrowUp', 'ShiftLeft'). Rebinding is done in Settings →
// Keybinds; the input layer reads the map live on every key event.
// ---------------------------------------------------------------------------

export interface Keybindings {
  forward: string;
  back: string;
  left: string;
  right: string;
  sprint: string;
  lookUp: string;
  lookDown: string;
  lookLeft: string;
  lookRight: string;
  lean: string;
  camera: string;
  /** Inventory: draw / holster the selected item (Q). */
  itemDraw: string;
  /** Inventory: cycle primary ↔ secondary (Tab). */
  itemCycle: string;
  /** Inventory: auto-draw + use the special when eligible (Space). LMB use is fixed. */
  itemSpecial: string;
}

export const KEYBIND_ACTIONS = [
  'forward', 'back', 'left', 'right', 'sprint',
  'lookUp', 'lookDown', 'lookLeft', 'lookRight', 'lean', 'camera',
  'itemDraw', 'itemCycle', 'itemSpecial',
] as const;

export const DEFAULT_KEYBINDINGS: Keybindings = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  sprint: 'ShiftLeft',
  lookUp: 'ArrowUp',
  lookDown: 'ArrowDown',
  lookLeft: 'ArrowLeft',
  lookRight: 'ArrowRight',
  lean: 'KeyE',
  camera: 'KeyV',
  itemDraw: 'KeyQ',
  itemCycle: 'Tab',
  itemSpecial: 'Space',
};

export function sanitizeKeybindings(raw: unknown): Keybindings {
  const r = (raw ?? {}) as Partial<Keybindings>;
  const out = { ...DEFAULT_KEYBINDINGS };
  for (const action of KEYBIND_ACTIONS) {
    const v = r[action];
    if (typeof v === 'string' && v.length > 0) out[action] = v;
  }
  return out;
}

const KEYBIND_STORAGE_KEY = 'netinfantry.keybindings';

export function loadKeybindings(storage: Storage = window.localStorage): Keybindings {
  try {
    const raw = storage.getItem(KEYBIND_STORAGE_KEY);
    if (raw) return sanitizeKeybindings(JSON.parse(raw) as unknown);
  } catch {
    // corrupted/blocked storage → defaults
  }
  return { ...DEFAULT_KEYBINDINGS };
}

export function saveKeybindings(bindings: Keybindings, storage: Storage = window.localStorage): void {
  try {
    storage.setItem(KEYBIND_STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    // storage full/blocked — settings stay session-only
  }
}

// ---------------------------------------------------------------------------
// Item settings — held-item behaviour preferences.
//   afterSpecial: 'holster' (default) → stay holstered after using the special;
//                 'restore' → re-draw the item that was drawn before it.
// The Actions menu will be able to override this per tab in a future release.
// ---------------------------------------------------------------------------

export type AfterSpecialSetting = 'holster' | 'restore';

export interface ItemSettings {
  afterSpecial: AfterSpecialSetting;
}

export const DEFAULT_ITEM_SETTINGS: ItemSettings = { afterSpecial: 'holster' };

export function sanitizeItemSettings(raw: unknown): ItemSettings {
  const r = (raw ?? {}) as Partial<ItemSettings>;
  return {
    afterSpecial: r.afterSpecial === 'restore' ? 'restore' : 'holster',
  };
}

const ITEM_STORAGE_KEY = 'netinfantry.itemSettings';

export function loadItemSettings(storage: Storage = window.localStorage): ItemSettings {
  try {
    const raw = storage.getItem(ITEM_STORAGE_KEY);
    if (raw) return sanitizeItemSettings(JSON.parse(raw) as unknown);
  } catch {
    // corrupted/blocked storage → defaults
  }
  return { ...DEFAULT_ITEM_SETTINGS };
}

export function saveItemSettings(settings: ItemSettings, storage: Storage = window.localStorage): void {
  try {
    storage.setItem(ITEM_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // storage full/blocked — settings stay session-only
  }
}

// ---------------------------------------------------------------------------
// Text settings — chat defaults for the Text window.
//   defaultTarget: 'public' (broadcast) | 'direct' (defaultDirectTarget slot).
// ---------------------------------------------------------------------------

export type TextDefaultTarget = 'public' | 'direct';

export interface TextSettings {
  defaultTarget: TextDefaultTarget;
  /** Player slot used when defaultTarget = 'direct'. */
  defaultDirectTarget: number;
}

export const DEFAULT_TEXT_SETTINGS: TextSettings = { defaultTarget: 'public', defaultDirectTarget: 1 };
export const DIRECT_TARGET_MIN = 0;
export const DIRECT_TARGET_MAX = 9;

export function sanitizeTextSettings(raw: unknown): TextSettings {
  const r = (raw ?? {}) as Partial<TextSettings>;
  const direct = Number(r.defaultDirectTarget);
  return {
    defaultTarget: r.defaultTarget === 'direct' ? 'direct' : 'public',
    defaultDirectTarget: Number.isFinite(direct)
      ? Math.min(DIRECT_TARGET_MAX, Math.max(DIRECT_TARGET_MIN, Math.round(direct)))
      : DEFAULT_TEXT_SETTINGS.defaultDirectTarget,
  };
}

const TEXT_STORAGE_KEY = 'netinfantry.textSettings';

export function loadTextSettings(storage: Storage = window.localStorage): TextSettings {
  try {
    const raw = storage.getItem(TEXT_STORAGE_KEY);
    if (raw) return sanitizeTextSettings(JSON.parse(raw) as unknown);
  } catch {
    // corrupted/blocked storage → defaults
  }
  return { ...DEFAULT_TEXT_SETTINGS };
}

export function saveTextSettings(settings: TextSettings, storage: Storage = window.localStorage): void {
  try {
    storage.setItem(TEXT_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // storage full/blocked — settings stay session-only
  }
}

// ---------------------------------------------------------------------------
// Quick toggles — optional convenience keys, DISABLED (null) by default; the
// user must assign a key in Settings → Quick toggles. `text` opens the Text
// window; the music entries bring back the removed O/M/B quick keys.
// ---------------------------------------------------------------------------

export type QuickToggleId = 'text' | 'musicAdd' | 'musicMute' | 'musicNext' | 'musicPlayPause';

export const QUICK_TOGGLE_IDS: readonly QuickToggleId[] = [
  'text',
  'musicAdd',
  'musicMute',
  'musicNext',
  'musicPlayPause',
];

export const QUICK_TOGGLE_LABELS: Record<QuickToggleId, string> = {
  text: 'Toggle Text window',
  musicAdd: 'Music: add track',
  musicMute: 'Music: mute',
  musicNext: 'Music: next track',
  musicPlayPause: 'Music: play / pause',
};

export type QuickToggleBindings = Record<QuickToggleId, string | null>;

export const DEFAULT_QUICK_TOGGLES: QuickToggleBindings = {
  text: null,
  musicAdd: null,
  musicMute: null,
  musicNext: null,
  musicPlayPause: null,
};

export function sanitizeQuickToggles(raw: unknown): QuickToggleBindings {
  const r = (raw ?? {}) as Partial<Record<QuickToggleId, unknown>>;
  const out = { ...DEFAULT_QUICK_TOGGLES };
  for (const id of QUICK_TOGGLE_IDS) {
    const v = r[id];
    if (typeof v === 'string' && v.length > 0) out[id] = v;
  }
  return out;
}

const QUICK_TOGGLE_STORAGE_KEY = 'netinfantry.quickToggles';

export function loadQuickToggles(storage: Storage = window.localStorage): QuickToggleBindings {
  try {
    const raw = storage.getItem(QUICK_TOGGLE_STORAGE_KEY);
    if (raw) return sanitizeQuickToggles(JSON.parse(raw) as unknown);
  } catch {
    // corrupted/blocked storage → defaults (all disabled)
  }
  return { ...DEFAULT_QUICK_TOGGLES };
}

export function saveQuickToggles(bindings: QuickToggleBindings, storage: Storage = window.localStorage): void {
  try {
    storage.setItem(QUICK_TOGGLE_STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    // storage full/blocked — settings stay session-only
  }
}

// ---------------------------------------------------------------------------
// Control settings — double-tap gestures.
//   double-tap W → sprint; double-tap S → tip-walk backwards (slow sneak).
// ---------------------------------------------------------------------------

export interface ControlSettings {
  /** Max ms between two taps of the same key to count as a double-tap. */
  doubleTapWindowMs: number;
  /** Backward speed multiplier while tip-walking (0.1–1). */
  tiptoeSpeed: number;
}

export const DEFAULT_CONTROL_SETTINGS: ControlSettings = { doubleTapWindowMs: 250, tiptoeSpeed: 0.4 };
export const DOUBLE_TAP_MIN_MS = 100;
export const DOUBLE_TAP_MAX_MS = 600;
export const TIPTOE_MIN = 0.1;
export const TIPTOE_MAX = 1;

function clampRange(v: number, lo: number, hi: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.min(hi, Math.max(lo, v));
}

export function sanitizeControlSettings(raw: unknown): ControlSettings {
  const r = (raw ?? {}) as Partial<ControlSettings>;
  return {
    doubleTapWindowMs: Math.round(
      clampRange(Number(r.doubleTapWindowMs) || DEFAULT_CONTROL_SETTINGS.doubleTapWindowMs,
        DOUBLE_TAP_MIN_MS, DOUBLE_TAP_MAX_MS, DEFAULT_CONTROL_SETTINGS.doubleTapWindowMs)),
    tiptoeSpeed: clampRange(Number(r.tiptoeSpeed) || DEFAULT_CONTROL_SETTINGS.tiptoeSpeed,
      TIPTOE_MIN, TIPTOE_MAX, DEFAULT_CONTROL_SETTINGS.tiptoeSpeed),
  };
}

const CONTROL_STORAGE_KEY = 'netinfantry.controlSettings';

export function loadControlSettings(storage: Storage = window.localStorage): ControlSettings {
  try {
    const raw = storage.getItem(CONTROL_STORAGE_KEY);
    if (raw) return sanitizeControlSettings(JSON.parse(raw) as unknown);
  } catch {
    // corrupted/blocked storage → defaults
  }
  return { ...DEFAULT_CONTROL_SETTINGS };
}

export function saveControlSettings(settings: ControlSettings, storage: Storage = window.localStorage): void {
  try {
    storage.setItem(CONTROL_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // storage full/blocked — settings stay session-only
  }
}

/** Friendly display label for a KeyboardEvent.code (e.g. 'KeyW' → 'W'). */
export function keyLabel(code: string): string {
  if (code.startsWith('Arrow')) return { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }[code] ?? code;
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'Space') return 'Space';
  if (code === 'Escape') return 'Esc';
  if (code.startsWith('Key')) return code.slice(3);
  return code;
}

// ---------------------------------------------------------------------------
// Integrated-menu settings (default tab shown on every open).
// ---------------------------------------------------------------------------

export interface ImSettings {
  /** IM_TABS id to activate whenever the menu opens (default 'home'). */
  defaultTab: string;
}

export const DEFAULT_IM_SETTINGS: ImSettings = { defaultTab: 'home' };

export function sanitizeImSettings(raw: unknown): ImSettings {
  const r = (raw ?? {}) as Partial<ImSettings>;
  return { defaultTab: typeof r.defaultTab === 'string' && r.defaultTab ? r.defaultTab : 'home' };
}

const IM_STORAGE_KEY = 'netinfantry.imSettings';

export function loadImSettings(storage: Storage = window.localStorage): ImSettings {
  try {
    const raw = storage.getItem(IM_STORAGE_KEY);
    if (raw) return sanitizeImSettings(JSON.parse(raw) as unknown);
  } catch {
    // corrupted/blocked storage → defaults
  }
  return { ...DEFAULT_IM_SETTINGS };
}

export function saveImSettings(settings: ImSettings, storage: Storage = window.localStorage): void {
  try {
    storage.setItem(IM_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // storage full/blocked — settings stay session-only
  }
}

// ---------------------------------------------------------------------------
// Debug settings (developer toggles).
// ---------------------------------------------------------------------------

export interface DebugSettings {
  /** Render the whole-body collision boxes (not the body-part hitboxes). */
  showCollision: boolean;
}

export const DEFAULT_DEBUG_SETTINGS: DebugSettings = { showCollision: false };

export function sanitizeDebugSettings(raw: unknown): DebugSettings {
  const r = (raw ?? {}) as Partial<DebugSettings>;
  return { showCollision: r.showCollision === true };
}

const DEBUG_STORAGE_KEY = 'netinfantry.debugSettings';

export function loadDebugSettings(storage: Storage = window.localStorage): DebugSettings {
  try {
    const raw = storage.getItem(DEBUG_STORAGE_KEY);
    if (raw) return sanitizeDebugSettings(JSON.parse(raw) as unknown);
  } catch {
    // corrupted/blocked storage → defaults
  }
  return { ...DEFAULT_DEBUG_SETTINGS };
}

export function saveDebugSettings(settings: DebugSettings, storage: Storage = window.localStorage): void {
  try {
    storage.setItem(DEBUG_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // storage full/blocked — settings stay session-only
  }
}
