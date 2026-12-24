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
