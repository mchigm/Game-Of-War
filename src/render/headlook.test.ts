import { describe, expect, it } from 'vitest';
import { BODY_CATCH_UP_RATE, CATCH_UP_OFFSET, HeadLook, MAX_HEAD_OFFSET, wrapAngle } from './headlook.ts';

const DT = 1 / 60;

describe('HeadLook', () => {
  it('wraps angles into (-π, π]', () => {
    expect(wrapAngle(0)).toBe(0);
    expect(wrapAngle(Math.PI)).toBe(Math.PI);
    expect(wrapAngle(-Math.PI)).toBe(Math.PI);
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 5);
    expect(wrapAngle(-1.5 * Math.PI)).toBeCloseTo(Math.PI / 2, 5);
  });

  it('lets the head turn ±85° without moving the body', () => {
    const hl = new HeadLook();
    hl.update(0.6, false, false, DT); // turn right 0.6 rad
    expect(hl.headOffset).toBeCloseTo(0.6, 5);
    expect(hl.bodyYaw).toBe(0);

    hl.update(-1.4, false, false, DT); // turn left: offset = 0.6 - 1.4 = -0.8
    expect(hl.headOffset).toBeCloseTo(-0.8, 5);
    expect(hl.bodyYaw).toBe(0);
  });

  it('forces the body to turn once the head exceeds ±85°, until the angle ≤ 15°', () => {
    const hl = new HeadLook();
    // Turn the head right past the limit.
    hl.update(MAX_HEAD_OFFSET + 0.2, false, false, DT);
    expect(hl.headOffset).toBeGreaterThan(MAX_HEAD_OFFSET);
    expect(hl.bodyYaw).toBeGreaterThan(0); // catch-up begins immediately

    // Keep stepping without turning: the body catches up until offset ≤ 15°.
    for (let i = 0; i < 200; i++) hl.update(0, false, false, DT);
    expect(hl.bodyYaw).toBeGreaterThan(0);
    expect(hl.headOffset).toBeLessThanOrEqual(CATCH_UP_OFFSET + 1e-6);
  });

  it('catches up on the left side too', () => {
    const hl = new HeadLook();
    hl.update(-(MAX_HEAD_OFFSET + 0.2), false, false, DT);
    for (let i = 0; i < 200; i++) hl.update(0, false, false, DT);
    expect(hl.bodyYaw).toBeLessThan(0);
    expect(hl.headOffset).toBeGreaterThanOrEqual(-CATCH_UP_OFFSET - 1e-6);
  });

  it('view sprint (double-tap) rotates the body to the view and locks them together', () => {
    const hl = new HeadLook();
    hl.update(0.5, false, false, DT); // look right first
    expect(hl.headOffset).toBeCloseTo(0.5, 5);
    expect(hl.bodyYaw).toBe(0);

    // Double-tap sprint start: the body rotates to face the view.
    hl.update(0, true, true, DT);
    expect(hl.bodyYaw).toBeCloseTo(0.5, 5);
    expect(hl.headOffset).toBeCloseTo(0, 5);

    // While view-sprinting, turning rotates body + head together.
    hl.update(0.3, true, true, DT);
    expect(hl.headOffset).toBeCloseTo(0, 5);
    expect(hl.bodyYaw).toBeCloseTo(0.8, 5);
    expect(hl.headYaw).toBeCloseTo(0.8, 5);
  });

  it('body sprint (Shift) keeps the body direction and leaves the head free', () => {
    const hl = new HeadLook();
    hl.update(0.5, false, false, DT); // look right first
    expect(hl.headOffset).toBeCloseTo(0.5, 5);

    // Shift sprint: the body does NOT rotate to the view; it keeps its facing.
    hl.update(0, true, false, DT);
    expect(hl.bodyYaw).toBe(0);
    expect(hl.headOffset).toBeCloseTo(0.5, 5);

    // Turning while body-sprinting only moves the head (body direction is fixed).
    hl.update(0.3, true, false, DT);
    expect(hl.bodyYaw).toBe(0);
    expect(hl.headOffset).toBeCloseTo(0.8, 5);
  });

  it('body catch-up rate is faster than a typical view turn rate', () => {
    expect(BODY_CATCH_UP_RATE).toBeGreaterThan(2.4);
  });
});
