/**
 * Humanoid hitbox system (pure). Every humanoid — players, enemies, and any
 * future NPC — shares the same body-part layout and the same whole-body
 * collision box.
 *
 * Dimension convention (matches the authoring specs): part sizes are given as
 * (width X, depth Z, height Y); `halfExtents` stores [x, y, z] halves in the
 * entity's local axes (yaw 0 = facing +Z).
 *
 * Body parts (local space, feet at y=0):
 *   legs  — 2 boxes         (.10 × .175 × .95)
 *   body  — 1 oval          (.225 × .15 × .6)
 *   neck  — 1 cylinder      (.05 × .05 × .05)
 *   head  — 1 ellipsoid     (.15 × .175 × .10)
 *   arms  — 4 boxes, two per side:
 *             upper arm (.075 × .10 × .15), forearm (.025 × .20 × .5)
 *
 * Collision box (whole-body AABB): width = 0.75 × totalWidth (person width
 * 0.375 ± 0.1875 lean), depth 0.22, height = the pose's current height.
 */

export type PartShape = 'box' | 'oval' | 'cylinder' | 'ellipsoid';

export interface HitPart {
  shape: PartShape;
  /** Center relative to the entity origin (feet at y=0, yaw 0 facing +Z). */
  center: [number, number, number];
  /** [x = width/2, y = height/2, z = depth/2] in local axes. */
  halfExtents: [number, number, number];
}

export interface TransformedPart extends HitPart {
  /** Entity body yaw (radians); the part is rotated about Y by this. */
  yaw: number;
}

export interface Aabb {
  min: [number, number, number];
  max: [number, number, number];
}

export interface HumanoidPose {
  x: number;
  y: number;
  z: number;
  /** Body facing (radians). */
  yaw: number;
  /** Head facing (radians). The head part rotates with the HEAD; defaults to `yaw`. */
  headYaw?: number;
  /** View lean: -1 = lean left, +1 = lean right (widens/narrows the collision box). */
  lean?: number;
  /** Current pose height (standing = STANDING_HEIGHT; crouch/prone lower it later). */
  height?: number;
}

export const STANDING_HEIGHT = 1.7;
export const PERSON_WIDTH = 0.375;
export const LEAN_WIDTH = 0.1875;
/** Collision box width factor over the (lean-adjusted) total width. */
export const COLLISION_WIDTH_FACTOR = 0.75;
export const COLLISION_DEPTH = 0.22;

/** The shared local body-part layout (players and enemies use the same boxes). */
export function humanoidParts(): HitPart[] {
  return [
    // Legs — two boxes.
    { shape: 'box', center: [-0.0625, 0.475, 0], halfExtents: [0.05, 0.475, 0.0875] },
    { shape: 'box', center: [0.0625, 0.475, 0], halfExtents: [0.05, 0.475, 0.0875] },
    // Body — oval (treated as an ellipsoid for hit tests).
    { shape: 'oval', center: [0, 1.25, 0], halfExtents: [0.1125, 0.3, 0.075] },
    // Neck — cylinder (radius = x half-extent).
    { shape: 'cylinder', center: [0, 1.575, 0], halfExtents: [0.025, 0.025, 0.025] },
    // Head — ellipsoid.
    { shape: 'ellipsoid', center: [0, 1.65, 0], halfExtents: [0.075, 0.05, 0.0875] },
    // Arms — four boxes (upper + forearm per side), hanging at the sides.
    { shape: 'box', center: [-0.15, 1.475, 0], halfExtents: [0.0375, 0.075, 0.05] },
    { shape: 'box', center: [-0.15, 1.15, 0], halfExtents: [0.0125, 0.25, 0.1] },
    { shape: 'box', center: [0.15, 1.475, 0], halfExtents: [0.0375, 0.075, 0.05] },
    { shape: 'box', center: [0.15, 1.15, 0], halfExtents: [0.0125, 0.25, 0.1] },
  ];
}

/** Oriented half-extents of the whole-body collision footprint (local axes). */
export function collisionHalfExtents(pose: HumanoidPose): [number, number] {
  const lean = clamp(pose.lean ?? 0, -1, 1);
  const totalWidth = PERSON_WIDTH + lean * LEAN_WIDTH;
  return [(COLLISION_WIDTH_FACTOR * totalWidth) / 2, COLLISION_DEPTH / 2];
}

/**
 * Whole-body collision box for a pose. The footprint (width × depth) is now
 * oriented by the body `yaw`, so a character facing sideways has a sideways
 * footprint. Returns the axis-aligned bounding box of the rotated footprint
 * (height = pose height; `y` span is unaffected by yaw).
 */
export function collisionBoxFor(pose: HumanoidPose): Aabb {
  const [hw, hd] = collisionHalfExtents(pose);
  const h = pose.height ?? STANDING_HEIGHT;
  const c = Math.cos(pose.yaw);
  const s = Math.sin(pose.yaw);
  // Rotate the four footprint corners; the AABB is the min/max over them.
  const cx = pose.x;
  const cz = pose.z;
  const corners: Array<[number, number]> = [
    [cx + hw * c - hd * s, cz + hw * s + hd * c],
    [cx + hw * c + hd * s, cz + hw * s - hd * c],
    [cx - hw * c - hd * s, cz - hw * s + hd * c],
    [cx - hw * c + hd * s, cz - hw * s - hd * c],
  ];
  let minX = corners[0]![0];
  let maxX = corners[0]![0];
  let minZ = corners[0]![1];
  let maxZ = corners[0]![1];
  for (const [x, z] of corners) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return {
    min: [minX, pose.y, minZ],
    max: [maxX, pose.y + h, maxZ],
  };
}

/** Transform the local part layout into world space for a pose. */
export function hitboxesFor(pose: HumanoidPose): { parts: TransformedPart[]; collision: Aabb } {
  const headYaw = pose.headYaw ?? pose.yaw;
  const parts: TransformedPart[] = humanoidParts().map((p) => {
    // The head rotates with the HEAD (view); everything else with the body.
    const isHead = p.shape === 'ellipsoid';
    const yaw = isHead ? headYaw : pose.yaw;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return {
      ...p,
      yaw,
      center: [
        pose.x + p.center[0] * c + p.center[2] * s,
        pose.y + p.center[1],
        pose.z - p.center[0] * s + p.center[2] * c,
      ],
    };
  });
  return { parts, collision: collisionBoxFor(pose) };
}

/** World point → part-local coordinates (inverse yaw rotation about Y). */
function toLocal(part: TransformedPart, p: [number, number, number]): [number, number, number] {
  const cos = Math.cos(part.yaw);
  const sin = Math.sin(part.yaw);
  const dx = p[0] - part.center[0];
  const dz = p[2] - part.center[2];
  return [dx * cos - dz * sin, p[1] - part.center[1], dx * sin + dz * cos];
}

/** Whether a world point lies inside a hit part (shape-aware). */
export function pointInPart(part: TransformedPart, p: [number, number, number]): boolean {
  const [lx, ly, lz] = toLocal(part, p);
  const [hx, hy, hz] = part.halfExtents;
  switch (part.shape) {
    case 'cylinder': {
      if (Math.abs(ly) > hy) return false;
      const r = hx;
      return lx * lx + lz * lz <= r * r;
    }
    case 'ellipsoid':
    case 'oval': {
      const a = hx > 0 ? hx : 1e-9;
      const b = hy > 0 ? hy : 1e-9;
      const c = hz > 0 ? hz : 1e-9;
      return (lx / a) ** 2 + (ly / b) ** 2 + (lz / c) ** 2 <= 1;
    }
    case 'box':
    default:
      return Math.abs(lx) <= hx && Math.abs(ly) <= hy && Math.abs(lz) <= hz;
  }
}

/** Axis-aligned box overlap test. */
export function aabbOverlap(a: Aabb, b: Aabb): boolean {
  return (
    a.min[0] <= b.max[0] && a.max[0] >= b.min[0] &&
    a.min[1] <= b.max[1] && a.max[1] >= b.min[1] &&
    a.min[2] <= b.max[2] && a.max[2] >= b.min[2]
  );
}

/** Oriented footprint (4 [x, z] corners in world space; Y handled separately). */
export interface OrientedFootprint {
  x: number;
  z: number;
  yaw: number;
  halfX: number;
  halfZ: number;
}

/**
 * Axis-separated (SAT) overlap of two yaw-oriented footprints in the XZ plane.
 * Unlike `aabbOverlap`, this respects facing so a sideways character's collision
 * footprint is tested correctly (Y overlap is the caller's responsibility).
 */
export function orientedFootprintsOverlap(a: OrientedFootprint, b: OrientedFootprint): boolean {
  const corners = (f: OrientedFootprint): Array<[number, number]> => {
    const c = Math.cos(f.yaw);
    const s = Math.sin(f.yaw);
    const hx = f.halfX;
    const hz = f.halfZ;
    return [
      [f.x + hx * c - hz * s, f.z + hx * s + hz * c],
      [f.x + hx * c + hz * s, f.z + hx * s - hz * c],
      [f.x - hx * c - hz * s, f.z - hx * s + hz * c],
      [f.x - hx * c + hz * s, f.z - hx * s - hz * c],
    ];
  };
  const project = (pts: Array<[number, number]>, axis: [number, number]): [number, number] => {
    let mn = Infinity;
    let mx = -Infinity;
    for (const [px, pz] of pts) {
      const d = px * axis[0] + pz * axis[1];
      if (d < mn) mn = d;
      if (d > mx) mx = d;
    }
    return [mn, mx];
  };
  const axes: Array<[number, number]> = [
    [Math.cos(a.yaw), Math.sin(a.yaw)],
    [-Math.sin(a.yaw), Math.cos(a.yaw)],
    [Math.cos(b.yaw), Math.sin(b.yaw)],
    [-Math.sin(b.yaw), Math.cos(b.yaw)],
  ];
  const ca = corners(a);
  const cb = corners(b);
  for (const axis of axes) {
    const [a0, a1] = project(ca, axis);
    const [b0, b1] = project(cb, axis);
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}

/** Oriented collision footprint of a pose (for SAT overlap tests). */
export function collisionFootprint(pose: HumanoidPose): OrientedFootprint {
  const [hx, hz] = collisionHalfExtents(pose);
  return { x: pose.x, z: pose.z, yaw: pose.yaw, halfX: hx, halfZ: hz };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
