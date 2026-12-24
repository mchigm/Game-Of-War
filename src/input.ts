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
}

/**
 * Keyboard-only input (no mouse/pointer-lock). Movement is WASD; the arrow
 * keys drive the view (up = look up, down = look down, left = look left,
 * right = look right); holding `E` with Left/Right arrows leans the view
 * instead of turning it. `V` toggles the 1st/3rd-person camera.
 */
export function bindInput(opts: { onToggle(): void }): {
  move(): MoveState;
  view(): ViewState;
  dispose(): void;
} {
  const keys = new Map<string, number>();

  const down = (e: KeyboardEvent): void => {
    if (e.code === 'KeyV' && !e.repeat) opts.onToggle();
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

  function move(): MoveState {
    // A = strafe LEFT (+1 → the sim moves −X, which is screen-left), D = RIGHT.
    const x = (keys.has('KeyA') ? 1 : 0) - (keys.has('KeyD') ? 1 : 0);
    const z = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);

    return {
      x,
      z,
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    };
  }

  function view(): ViewState {
    const leaning = keys.has('KeyE');

    // Plain arrows turn the view; with E held, Left/Right lean instead.
    const turnLeft = !leaning && keys.has('ArrowLeft') ? 1 : 0;
    const turnRight = !leaning && keys.has('ArrowRight') ? 1 : 0;
    const lookUp = !leaning && keys.has('ArrowUp') ? 1 : 0;
    const lookDown = !leaning && keys.has('ArrowDown') ? 1 : 0;

    let leanRight = 0;
    if (leaning) {
      if (keys.has('ArrowRight')) leanRight = 1;
      else if (keys.has('ArrowLeft')) leanRight = -1;
    }

    return {
      turnLeft: turnLeft - turnRight,
      lookUp: lookUp - lookDown,
      leanRight,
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
