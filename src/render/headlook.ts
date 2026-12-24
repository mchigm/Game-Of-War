/**
 * Head-look model: the view (camera yaw) belongs to the HEAD; the body has its
 * own facing that drives movement and the player model.
 *
 * Rules (radians):
 *  - The head turns freely relative to the body up to ±MAX_HEAD_OFFSET (85°).
 *  - Beyond that, the body is forced to turn (BODY_CATCH_UP_RATE) until the
 *    body↔head angle is ≤ CATCH_UP_OFFSET (15°).
 *  - Sprinting START resets the head offset (the view snaps to the body's
 *    facing); while sprinting, the head stays fixed to the body and turning
 *    rotates the body and head together as one unit.
 *
 * Pure — no DOM, no timers. Advance via `update(turnDelta, sprint, dtSec)`.
 */

export const MAX_HEAD_OFFSET = (85 * Math.PI) / 180;
export const CATCH_UP_OFFSET = (15 * Math.PI) / 180;
/** How fast the body rotates to catch up with the head (rad/s). */
export const BODY_CATCH_UP_RATE = 3.5;

/** Wrap an angle into (-π, π]. */
export function wrapAngle(a: number): number {
  const twoPi = Math.PI * 2;
  const r = ((((a + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
  return r === -Math.PI ? Math.PI : r;
}

export class HeadLook {
  /** Body facing (movement + model). */
  bodyYaw = 0;
  /** Head/view facing (camera). */
  headYaw = 0;
  /** +1 body catching up right, -1 left, 0 idle. */
  private catchDir: 1 | -1 | 0 = 0;
  /** Previous frame's sprint state — detects the sprint START edge. */
  private wasSprint = false;

  /** Head angle relative to the body, wrapped to (-π, π]; + = head right. */
  get headOffset(): number {
    return wrapAngle(this.headYaw - this.bodyYaw);
  }

  /**
   * Advance one frame. `turnDelta` is a yaw delta in radians (positive = turn
   * right); the sprint START resets the head to the body, then the head stays
   * fixed to the body while sprinting; `dtSec` is the frame time.
   */
  update(turnDelta: number, sprint: boolean, dtSec: number): void {
    if (sprint) {
      if (!this.wasSprint) {
        // Sprint start: snap the view to the body's facing.
        this.headYaw = this.bodyYaw;
      }
      // Head fixed to the body while sprinting: turning rotates both together.
      this.bodyYaw += turnDelta;
      this.headYaw += turnDelta;
      this.catchDir = 0;
    } else {
      this.headYaw += turnDelta;
      const off = this.headOffset;
      if (off > MAX_HEAD_OFFSET) this.catchDir = 1;
      else if (off < -MAX_HEAD_OFFSET) this.catchDir = -1;
      if (this.catchDir === 1 && off <= CATCH_UP_OFFSET) this.catchDir = 0;
      else if (this.catchDir === -1 && off >= -CATCH_UP_OFFSET) this.catchDir = 0;
      if (this.catchDir !== 0) {
        this.bodyYaw += this.catchDir * BODY_CATCH_UP_RATE * dtSec;
      }
    }
    this.bodyYaw = wrapAngle(this.bodyYaw);
    this.headYaw = wrapAngle(this.headYaw);
    this.wasSprint = sprint;
  }
}
