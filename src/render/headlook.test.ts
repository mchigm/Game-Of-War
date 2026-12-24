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
    hl.update(0.6, false, DT); // turn right 0.6 rad
    expect(hl.headOffset).toBeCloseTo(0.6, 5);
    expect(hl.bodyYaw).toBe(0);

    hl.update(-1.4, false, DT); // turn left: offset = 0.6 - 1.4 = -0.8
    expect(hl.headOffset).toBeCloseTo(-0.8, 5);
    expect(hl.bodyYaw).toBe(0);
  });

  it('forces the body to turn once the head exceeds ±85°, until the angle ≤ 15°', () => {
    const hl = new HeadLook();
    // Turn the head right past the limit.
    hl.update(MAX_HEAD_OFFSET + 0.2, false, DT);
    expect(hl.headOffset).toBeGreaterThan(MAX_HEAD_OFFSET);
    expect(hl.bodyYaw).toBeGreaterThan(0); // catch-up begins immediately

    // Keep stepping without turning: the body catches up until offset ≤ 15°.
    for (let i = 0; i < 200; i++) hl.update(0, false, DT);
    expect(hl.bodyYaw).toBeGreaterThan(0);
    expect(hl.headOffset).toBeLessThanOrEqual(CATCH_UP_OFFSET + 1e-6);
  });

  it('catches up on the left side too', () => {
    const hl = new HeadLook();
    hl.update(-(MAX_HEAD_OFFSET + 0.2), false, DT);
    for (let i = 0; i < 200; i++) hl.update(0, false, DT);
    expect(hl.bodyYaw).toBeLessThan(0);
    expect(hl.headOffset).toBeGreaterThanOrEqual(-CATCH_UP_OFFSET - 1e-6);
  });

  it('sprint START resets the head offset, then keeps the head fixed while sprinting', () => {
    const hl = new HeadLook();
    hl.update(0.5, false, DT); // look right first
    expect(hl.headOffset).toBeCloseTo(0.5, 5);

    // Sprint start: the view snaps back to the body.
    hl.update(0, true, DT);
    expect(hl.headOffset).toBeCloseTo(0, 5);

    // While sprinting, turning rotates body and head together (offset stays 0).
    hl.update(0.3, true, DT);
    expect(hl.headOffset).toBeCloseTo(0, 5);
    expect(hl.bodyYaw).toBeCloseTo(0.3, 5);
    expect(hl.headYaw).toBeCloseTo(0.3, 5);
  });

  it('body catch-up rate is faster than a typical view turn rate', () => {
    expect(BODY_CATCH_UP_RATE).toBeGreaterThan(2.4);
  });
});
