/**
 * Head-look model: the view (camera yaw) belongs to the HEAD; the body has its
 * own facing that drives movement and the player model.
 *
 * Rules (radians):
 *  - The head turns freely relative to the body up to ±MAX_HEAD_OFFSET (85°).
 *  - Beyond that, the body is forced to turn (BODY_CATCH_UP_RATE) until the
 *    body↔head angle is ≤ CATCH_UP_OFFSET (15°).
 *  - View-directed sprint (double-tap forward) rotates the BODY to face the
 *    view, then locks head + body together so turning rotates both and you
 *    sprint toward where you're looking.
 *  - Body-directed sprint (holding Shift) keeps the body facing and sprints in
 *    that direction while the head stays free to keep looking around.
 *
 * Pure — no DOM, no timers. Advance via
 * `update(turnDelta, sprint, sprintTowardView, dtSec)`.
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
  /** Previous frame's view-directed sprint state — detects the double-tap edge. */
  private wasSprintTowardView = false;

  /** Head angle relative to the body, wrapped to (-π, π]; + = head right. */
  get headOffset(): number {
    return wrapAngle(this.headYaw - this.bodyYaw);
  }

  /**
   * Advance one frame. `turnDelta` is a yaw delta in radians (positive = turn
   * right); `sprint` is whether the player is sprinting; `sprintTowardView`
   * selects the view-directed (double-tap) vs body-directed (Shift) sprint
   * mode; `dtSec` is the frame time.
   */
  update(turnDelta: number, sprint: boolean, sprintTowardView: boolean, dtSec: number): void {
    if (sprint) {
      if (sprintTowardView) {
        // Double-tap forward: rotate the body to face the view, then keep the
        // head locked to the body so turning rotates both and you sprint toward
        // where you're looking.
        if (!this.wasSprintTowardView) this.bodyYaw = this.headYaw;
        this.bodyYaw += turnDelta;
        this.headYaw += turnDelta;
      } else {
        // Shift sprint: sprint in the body's current direction; the head stays
        // free to keep looking around (the body does not turn).
        this.headYaw += turnDelta;
      }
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
    this.wasSprintTowardView = sprintTowardView;
  }
}
