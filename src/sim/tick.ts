/** Fixed simulation rate (Hz). Shared by single-player, 5v5, and global modes. */
export const TICK_HZ = 30;

export const TICK_MS = 1000 / TICK_HZ;

/**
 * Converts variable frame deltas into a whole number of fixed simulation ticks.
 * Simulation code must advance only through this clock so it stays independent
 * of render rate and reproducible in tests.
 */
export class TickClock {
  #accumulatorMs = 0;

  /** @returns number of ticks to simulate for this frame. */
  advance(deltaMs: number): number {
    this.#accumulatorMs += Math.max(0, deltaMs);
    const ticks = Math.floor(this.#accumulatorMs / TICK_MS);
    this.#accumulatorMs -= ticks * TICK_MS;
    return ticks;
  }

  reset(): void {
    this.#accumulatorMs = 0;
  }
}
