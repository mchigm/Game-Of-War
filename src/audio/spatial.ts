/**
 * Pure spatial-audio math — the numeric core of the directional / surround
 * layer. No DOM, no Web Audio, no timers, so it's unit-testable in `node`.
 *
 * The game's coordinate convention matches the camera: forward = +Z, screen
 * right = +X, up = +Y. A source's horizontal **azimuth** (0 = dead ahead,
 * + = right, ±180 = behind) drives a 3.1 fold-down: Left, Center, Right front
 * speakers plus a Low-Frequency-Effects (subwoofer) send. The listener has no
 * rear speakers, so rear directions fold to the nearest side.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ListenerPose {
  position: Vec3;
  /** Unit forward vector (game convention: +Z at yaw 0). */
  forward: Vec3;
  /** Unit up vector (+Y). */
  up: Vec3;
}

/** Max output channels — 3.1 = Left, Center, Right + LFE. */
export const MAX_CHANNELS = 4;

/** Bass send to the subwoofer (0–1 of the distance-attenuated signal). */
export const LFE_SEND = 0.5;

/** Default reference distance (world units) for the inverse-distance model. */
export const REF_DISTANCE = 1;

/** Rolloff factor for the inverse-distance model. */
export const ROLLOFF = 1;

/** Distance beyond which a source is fully attenuated (world units). */
export const MAX_DISTANCE = 60;

/**
 * Horizontal azimuth (degrees) of `source` from the listener: 0 = ahead,
 * + = right, − = left, ±180 = behind. Elevation is ignored (the 3.1 stage is
 * horizontal).
 */
export function azimuthDeg(listener: ListenerPose, source: Vec3): number {
  let fx = listener.forward.x;
  let fz = listener.forward.z;
  const flen = Math.hypot(fx, fz) || 1;
  fx /= flen;
  fz /= flen;
  const rx = source.x - listener.position.x;
  const rz = source.z - listener.position.z;
  const dot = fx * rx + fz * rz;
  const cross = fz * rx - fx * rz; // + = left, − = right (forward = +Z)
  return Math.atan2(cross, dot) * (180 / Math.PI);
}

/** Euclidean distance (world units) between the listener and a source. */
export function distance(listener: ListenerPose, source: Vec3): number {
  const dx = source.x - listener.position.x;
  const dy = source.y - listener.position.y;
  const dz = source.z - listener.position.z;
  return Math.hypot(dx, dy, dz);
}

/** Inverse-distance attenuation (0–1), clamped at `maxDistance`. */
export function distanceGain(
  d: number,
  ref = REF_DISTANCE,
  rolloff = ROLLOFF,
  max = MAX_DISTANCE,
): number {
  if (!Number.isFinite(d) || d < 0) return 0;
  if (d >= max) return 0;
  if (d <= ref) return 1;
  const g = ref / (ref + rolloff * (d - ref));
  return Math.max(0, Math.min(1, g));
}

export interface SurroundMix {
  left: number;
  center: number;
  right: number;
  lfe: number;
}

/**
 * 3.1 fold-down of a mono source to [L, C, R] + LFE. Front hemisphere pans
 * constant-power across the three front speakers; rear directions fold to the
 * nearest side (no rear speakers). The LFE is an omnidirectional bass send.
 * All gains are scaled by `gain` (typically `distanceGain`).
 */
export function surroundMix(azimuthDegValue: number, gain: number): SurroundMix {
  let a = azimuthDegValue % 360;
  if (a > 180) a -= 360; // [−180, 180)
  if (a > 90) a = 90; // fold rear-right → right
  else if (a < -90) a = -90; // fold rear-left → left
  const rad = (a * Math.PI) / 180;
  const side = Math.sin(rad);
  const center = Math.cos(rad);
  const left = Math.max(0, -side);
  const right = Math.max(0, side);
  const n = Math.sqrt(left * left + center * center + right * right) || 1;
  return {
    left: (left / n) * gain,
    center: (center / n) * gain,
    right: (right / n) * gain,
    lfe: LFE_SEND * gain,
  };
}
