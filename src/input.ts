export interface MoveState {
  x: number;
  z: number;
  sprint: boolean;
}

/**
 * Keyboard + pointer-look input. Movement is returned on demand; camera look
 * and the 1st/3rd-person toggle are delivered via callbacks.
 *
 * Opposite keys (A/D, W/S) use "last pressed wins": pressing both doesn't
 * cancel to a stop — the most recently pressed direction takes over. Press
 * order is tracked only on the initial keydown (ignoring OS auto-repeat), so
 * holding both keys doesn't flicker between directions.
 */
export function bindInput(opts: {
  canvas: HTMLElement;
  onLook(dx: number, dy: number): void;
  onToggle(): void;
}): { move(): MoveState; dispose(): void } {
  let pressCounter = 0;
  const keys = new Map<string, number>();

  const down = (e: KeyboardEvent): void => {
    if (e.code === 'KeyV' && !e.repeat) opts.onToggle();
    if (!e.repeat) keys.set(e.code, ++pressCounter);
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

  let locked = false;
  const onMouseMove = (e: MouseEvent): void => {
    if (locked) opts.onLook(e.movementX, e.movementY);
  };
  const onClick = (): void => {
    if (!locked) void opts.canvas.requestPointerLock();
  };
  const onLockChange = (): void => {
    locked = document.pointerLockElement === opts.canvas;
  };
  opts.canvas.addEventListener('click', onClick);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('pointerlockchange', onLockChange);

  function latest(codeA: string, codeB: string): number {
    return Math.max(keys.get(codeA) ?? -1, keys.get(codeB) ?? -1);
  }

  function move(): MoveState {
    const rightOrder = latest('KeyD', 'ArrowRight');
    const leftOrder = latest('KeyA', 'ArrowLeft');
    const forwardOrder = latest('KeyW', 'ArrowUp');
    const backOrder = latest('KeyS', 'ArrowDown');

    const x = rightOrder > leftOrder ? 1 : leftOrder > rightOrder ? -1 : 0;
    const z = forwardOrder > backOrder ? 1 : backOrder > forwardOrder ? -1 : 0;

    return {
      x,
      z,
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    };
  }

  return {
    move,
    dispose() {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', onBlur);
      opts.canvas.removeEventListener('click', onClick);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onLockChange);
      if (locked) document.exitPointerLock();
    },
  };
}
