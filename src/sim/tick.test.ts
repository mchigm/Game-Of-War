import { describe, expect, it } from 'vitest';
import { TickClock, TICK_MS } from './tick.ts';

describe('TickClock', () => {
  it('emits no tick before a full step has elapsed', () => {
    const clock = new TickClock();
    expect(clock.advance(TICK_MS / 2)).toBe(0);
    expect(clock.advance(TICK_MS / 2 - 0.01)).toBe(0);
  });

  it('carries leftover time into later frames', () => {
    const clock = new TickClock();
    expect(clock.advance(TICK_MS * 1.5)).toBe(1);
    expect(clock.advance(TICK_MS * 0.6)).toBe(1);
  });
});
