import type { Keybindings } from "./settings.ts";

export interface MoveState {
  x: number;
  z: number;
  sprint: boolean;
  /**
   * True when sprint is view-directed (triggered by double-tap forward): the
   * body rotates to face the view and sprints toward it. False when sprint is
   * body-directed (holding the sprint key): the player sprints in the body's
   * current facing.
   */
  sprintTowardView: boolean;
  /** True while double-tap-S tip-walking backwards (slow sneak). */
  tiptoe: boolean;
}

export interface ViewState {
  /** +1 = turn left, -1 = turn right, 0 = no turn. */
  turnLeft: number;
  /** +1 = look up, -1 = look down, 0 = neutral. */
  lookUp: number;
  /** +1 = lean right, -1 = lean left, 0 = upright. */
  leanRight: number;
  /** +1 = lean up (look over), -1 = lean down (focus ground), 0 = neutral. */
  leanUp: number;
}

/** Held levels for the inventory/item controls (the sim detects edges). */
export interface ItemState {
  /** Q — toggle draw / holster. */
  draw: boolean;
  /** Tab — cycle primary ↔ secondary. */
  cycle: boolean;
  /** Space — auto-draw + use the special when eligible. */
  special: boolean;
  /** LMB (canvas only, fixed binding) — use the drawn item. */
  use: boolean;
}

/**
 * Keyboard-only input (no mouse/pointer-lock). Movement is WASD; the arrow
 * keys drive the view (up = look up, down = look down, left = look left,
 * right = look right); holding `E` with an arrow leans instead of turning —
 * Left/Right lean sideways, Up leans up (look over), Down leans down (focus
 * ground). `V` toggles the 1st/3rd-person camera.
 *
 * Double-tap gestures (window from Settings → Controls): double-tap forward
 * sprints toward the view (the body rotates to face the view); double-tap back
 * tip-walks backwards while held. Holding the sprint key (Shift) sprints in the
 * body's current direction instead.
 *
 * Item controls: Q toggles draw/holster, Tab cycles primary ↔ secondary,
 * Space triggers the event-conditional special, and the left mouse button is
 * a fixed "use" binding on the canvas (no pointer lock — look stays on the
 * arrow keys). All four are sampled as held levels; the sim detects
 * press/hold/release. Item controls are suspended while the IM is open.
 *
 * All keys are looked up live through `getKeymap()` (rebindable in Settings →
 * Keybinds); rebinding takes effect immediately.
 */
export function bindInput(opts: {
  onToggle(): void;
  getKeymap(): Keybindings;
  getControlPrefs(): { doubleTapWindowMs: number };
  /** True while the integrated menu is open — suspends item controls. */
  isMenuOpen?: () => boolean;
  /** Element that accepts LMB "use" presses (the game canvas). */
  useTarget?: HTMLElement;
}): {
  move(): MoveState;
  view(): ViewState;
  items(): ItemState;
  dispose(): void;
} {
  const keys = new Map<string, number>();
  let lastTap: { code: string; at: number } | null = null;
  let autoSprint = false;
  let tiptoeArmed = false;

  // Latches guarantee a tap shorter than one sim tick still reaches the sim at
  // least once (the sim turns the level into a rising edge). Cleared on read.
  let latchDraw = false;
  let latchCycle = false;
  let latchSpecial = false;
  let latchUse = false;
  let pointerUse = false;

  const menuOpen = (): boolean => opts.isMenuOpen?.() ?? false;

  const down = (e: KeyboardEvent): void => {
    // Ignore keystrokes aimed at text fields (calculator input, etc.) so typing
    // never moves the player.
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
    if (e.code === opts.getKeymap().camera && !e.repeat) opts.onToggle();
    const km = opts.getKeymap();
    const inMenu = menuOpen();
    if (!inMenu && (e.code === km.itemDraw || e.code === km.itemCycle || e.code === km.itemSpecial)) {
      // Tab/Space would otherwise move focus/scroll the page during gameplay.
      e.preventDefault();
    }
    if (!e.repeat) {
      keys.set(e.code, 1);
      if (!inMenu) {
        if (e.code === km.itemDraw) latchDraw = true;
        if (e.code === km.itemCycle) latchCycle = true;
        if (e.code === km.itemSpecial) latchSpecial = true;
      }
      // Double-tap detection on the forward/back keys.
      if (e.code === km.forward || e.code === km.back) {
        const now = performance.now();
        if (lastTap && lastTap.code === e.code && now - lastTap.at <= opts.getControlPrefs().doubleTapWindowMs) {
          if (e.code === km.forward) autoSprint = true;
          else tiptoeArmed = true;
          lastTap = null;
        } else {
          lastTap = { code: e.code, at: now };
        }
      }
    }
  };
  const up = (e: KeyboardEvent): void => {
    keys.delete(e.code);
  };
  const onBlur = (): void => {
    keys.clear();
    lastTap = null;
    autoSprint = false;
    tiptoeArmed = false;
    latchDraw = latchCycle = latchSpecial = latchUse = false;
    pointerUse = false;
  };
  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || menuOpen()) return;
    pointerUse = true;
    latchUse = true;
  };
  const onPointerUp = (e: PointerEvent): void => {
    if (e.button === 0) pointerUse = false;
  };
  const onPointerCancel = (): void => {
    pointerUse = false;
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', onBlur);
  if (opts.useTarget) {
    opts.useTarget.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
  }

  function held(code: string): boolean {
    return keys.has(code);
  }

  function items(): ItemState {
    if (menuOpen()) {
      latchDraw = latchCycle = latchSpecial = latchUse = false;
      pointerUse = false;
      return { draw: false, cycle: false, special: false, use: false };
    }
    const km = opts.getKeymap();
    const state: ItemState = {
      draw: held(km.itemDraw) || latchDraw,
      cycle: held(km.itemCycle) || latchCycle,
      special: held(km.itemSpecial) || latchSpecial,
      use: pointerUse || latchUse,
    };
    latchDraw = latchCycle = latchSpecial = latchUse = false;
    return state;
  }

  function move(): MoveState {
    const km = opts.getKeymap();
    // A = strafe LEFT (+1 → the sim moves −X, which is screen-left), D = RIGHT.
    const x = (held(km.left) ? 1 : 0) - (held(km.right) ? 1 : 0);
    const z = (held(km.forward) ? 1 : 0) - (held(km.back) ? 1 : 0);
    // Either shift works when the sprint key is a shift; otherwise the bound key.
    const shiftSprint = held(km.sprint) ||
      (km.sprint.startsWith('Shift') && (held('ShiftLeft') || held('ShiftRight')));
    // Double-tap W arms view-directed sprint; it only applies while W stays held.
    if (!held(km.forward)) autoSprint = false;
    const sprintTowardView = autoSprint;
    const sprint = shiftSprint || autoSprint;
    // Double-tap S arms tip-walking; it only applies while S stays held.
    if (!held(km.back)) tiptoeArmed = false;
    const tiptoe = tiptoeArmed && z < 0;

    return { x, z, sprint, sprintTowardView, tiptoe };
  }

  function view(): ViewState {
    const km = opts.getKeymap();
    const leaning = held(km.lean);

    // Plain look keys turn the view; with lean held, Left/Right lean instead.
    const turnLeft = !leaning && held(km.lookLeft) ? 1 : 0;
    const turnRight = !leaning && held(km.lookRight) ? 1 : 0;
    const lookUp = !leaning && held(km.lookUp) ? 1 : 0;
    const lookDown = !leaning && held(km.lookDown) ? 1 : 0;

    let leanRight = 0;
    let leanUp = 0;
    if (leaning) {
      if (held(km.lookRight)) leanRight = 1;
      else if (held(km.lookLeft)) leanRight = -1;
      if (held(km.lookUp)) leanUp = 1;
      else if (held(km.lookDown)) leanUp = -1;
    }

    return {
      turnLeft: turnLeft - turnRight,
      lookUp: lookUp - lookDown,
      leanRight,
      leanUp,
    };
  }

  return {
    move,
    view,
    items,
    dispose() {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', onBlur);
      if (opts.useTarget) {
        opts.useTarget.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
      }
    },
  };
}
