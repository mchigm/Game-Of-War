import type { Keybindings } from "./settings.ts";

export interface MoveState {
  x: number;
  z: number;
  sprint: boolean;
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

/**
 * Keyboard-only input (no mouse/pointer-lock). Movement is WASD; the arrow
 * keys drive the view (up = look up, down = look down, left = look left,
 * right = look right); holding `E` with an arrow leans instead of turning —
 * Left/Right lean sideways, Up leans up (look over), Down leans down (focus
 * ground). `V` toggles the 1st/3rd-person camera.
 *
 * Double-tap gestures (window from Settings → Controls): double-tap forward
 * auto-sprints while held; double-tap back tip-walks backwards while held.
 *
 * All keys are looked up live through `getKeymap()` (rebindable in Settings →
 * Keybinds); rebinding takes effect immediately.
 */
export function bindInput(opts: {
  onToggle(): void;
  getKeymap(): Keybindings;
  getControlPrefs(): { doubleTapWindowMs: number };
}): {
  move(): MoveState;
  view(): ViewState;
  dispose(): void;
} {
  const keys = new Map<string, number>();
  let lastTap: { code: string; at: number } | null = null;
  let autoSprint = false;
  let tiptoeArmed = false;

  const down = (e: KeyboardEvent): void => {
    // Ignore keystrokes aimed at text fields (calculator input, etc.) so typing
    // never moves the player.
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
    if (e.code === opts.getKeymap().camera && !e.repeat) opts.onToggle();
    if (!e.repeat) {
      keys.set(e.code, 1);
      // Double-tap detection on the forward/back keys.
      const km = opts.getKeymap();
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
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', onBlur);

  function held(code: string): boolean {
    return keys.has(code);
  }

  function move(): MoveState {
    const km = opts.getKeymap();
    // A = strafe LEFT (+1 → the sim moves −X, which is screen-left), D = RIGHT.
    const x = (held(km.left) ? 1 : 0) - (held(km.right) ? 1 : 0);
    const z = (held(km.forward) ? 1 : 0) - (held(km.back) ? 1 : 0);
    // Either shift works when the sprint key is a shift; otherwise the bound key.
    const shiftSprint = held(km.sprint) ||
      (km.sprint.startsWith('Shift') && (held('ShiftLeft') || held('ShiftRight')));
    // Double-tap W arms auto-sprint; it only applies while W stays held.
    if (!held(km.forward)) autoSprint = false;
    const sprint = shiftSprint || autoSprint;
    // Double-tap S arms tip-walking; it only applies while S stays held.
    if (!held(km.back)) tiptoeArmed = false;
    const tiptoe = tiptoeArmed && z < 0;

    return { x, z, sprint, tiptoe };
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
    dispose() {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', onBlur);
    },
  };
}
