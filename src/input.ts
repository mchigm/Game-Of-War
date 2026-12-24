import type { Keybindings } from "./settings.ts";

export interface MoveState {
  x: number;
  z: number;
  sprint: boolean;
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
 * All keys are looked up live through `getKeymap()` (rebindable in Settings →
 * Keybinds); rebinding takes effect immediately.
 */
export function bindInput(opts: { onToggle(): void; getKeymap(): Keybindings }): {
  move(): MoveState;
  view(): ViewState;
  dispose(): void;
} {
  const keys = new Map<string, number>();

  const down = (e: KeyboardEvent): void => {
    if (e.code === opts.getKeymap().camera && !e.repeat) opts.onToggle();
    if (!e.repeat) keys.set(e.code, 1);
  };
  const up = (e: KeyboardEvent): void => {
    keys.delete(e.code);
  };
  const onBlur = (): void => {
    keys.clear();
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
    const sprint = held(km.sprint) ||
      (km.sprint.startsWith('Shift') && (held('ShiftLeft') || held('ShiftRight')));

    return { x, z, sprint };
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
