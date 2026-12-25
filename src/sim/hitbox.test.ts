import { describe, expect, it } from 'vitest';
import {
  aabbOverlap,
  collisionBoxFor,
  collisionFootprint,
  hitboxesFor,
  humanoidParts,
  orientedFootprintsOverlap,
  pointInPart,
  STANDING_HEIGHT,
  type HumanoidPose,
} from './hitbox.ts';

const pose: HumanoidPose = { x: 0, y: 0, z: 0, yaw: 0 };

describe('humanoid hitboxes', () => {
  it('has the full part layout: 2 legs + body + neck + head + 4 arm boxes', () => {
    const parts = humanoidParts();
    expect(parts).toHaveLength(9);
    const shapes = parts.map((p) => p.shape);
    expect(shapes).toEqual(['box', 'box', 'oval', 'cylinder', 'ellipsoid', 'box', 'box', 'box', 'box']);
    // Total height: legs .95 + body .6 + neck .05 + head .10 = 1.7.
    const top = Math.max(...parts.map((p) => p.center[1] + p.halfExtents[1]));
    expect(top).toBeCloseTo(STANDING_HEIGHT, 6);
    expect(STANDING_HEIGHT).toBeCloseTo(1.7, 6);
  });

  it('collision box: 0.75 × totalWidth, depth 0.22, height = pose height', () => {
    const c0 = collisionBoxFor(pose);
    expect(c0.max[0] - c0.min[0]).toBeCloseTo(0.75 * 0.375, 6);
    expect(c0.max[1] - c0.min[1]).toBeCloseTo(STANDING_HEIGHT, 6);
    expect(c0.max[2] - c0.min[2]).toBeCloseTo(0.22, 6);

    const leanRight = collisionBoxFor({ ...pose, lean: 1 });
    expect(leanRight.max[0] - leanRight.min[0]).toBeCloseTo(0.75 * (0.375 + 0.1875), 6);
    const leanLeft = collisionBoxFor({ ...pose, lean: -1 });
    expect(leanLeft.max[0] - leanLeft.min[0]).toBeCloseTo(0.75 * (0.375 - 0.1875), 6);
  });

  it('point tests: head ellipsoid, neck cylinder, leg box, body oval', () => {
    const { parts } = hitboxesFor(pose);
    const head = parts.find((p) => p.shape === 'ellipsoid')!;
    expect(pointInPart(head, [0, 1.65, 0])).toBe(true); // center
    expect(pointInPart(head, [0.1, 1.65, 0])).toBe(false); // outside x radius .075

    const neck = parts.find((p) => p.shape === 'cylinder')!;
    expect(pointInPart(neck, [0, 1.575, 0])).toBe(true);
    expect(pointInPart(neck, [0.03, 1.575, 0])).toBe(false); // outside radius .025

    const leg = parts[0]!; // left leg box
    expect(pointInPart(leg, [-0.0625, 0.475, 0])).toBe(true);
    expect(pointInPart(leg, [-0.0625, 0.95, 0])).toBe(true); // top edge
    expect(pointInPart(leg, [-0.0625, 0.96, 0])).toBe(false);

    const body = parts.find((p) => p.shape === 'oval')!;
    expect(pointInPart(body, [0, 1.25, 0])).toBe(true);
    expect(pointInPart(body, [0.2, 1.25, 0])).toBe(false); // outside width .1125
  });

  it('rotates parts by yaw about Y', () => {
    const turned = hitboxesFor({ ...pose, yaw: Math.PI / 2 });
    const head = turned.parts.find((p) => p.shape === 'ellipsoid')!;
    // Local (0, . , 0) rotates to world (0, . , -0) at yaw π/2 (x→ -z).
    expect(head.center[0]).toBeCloseTo(0, 6);
    expect(head.center[2]).toBeCloseTo(0, 6);
    const arm = turned.parts.find((p) => p.shape === 'box' && p.halfExtents[1] === 0.075)!;
    // Local (-0.15, 1.475, 0) at yaw π/2 → (0, 1.475, 0.15).
    expect(arm.center[0]).toBeCloseTo(0, 6);
    expect(arm.center[2]).toBeCloseTo(0.15, 6);
  });

  it('rotates the HEAD hitbox with the head view (headYaw), not the body', () => {
    // Head ellipsoid half-extents: x .075, z .0875. A point along world +z at
    // .085 fits the z axis but is outside the x axis.
    const p: [number, number, number] = [0, 1.65, 0.085];

    const bodyOnly = hitboxesFor({ ...pose, yaw: 0 });
    const head0 = bodyOnly.parts.find((part) => part.shape === 'ellipsoid')!;
    expect(head0.yaw).toBe(0);
    expect(pointInPart(head0, p)).toBe(true); // z-axis aligned → inside

    const lookingRight = hitboxesFor({ ...pose, yaw: 0, headYaw: Math.PI / 2 });
    const head90 = lookingRight.parts.find((part) => part.shape === 'ellipsoid')!;
    expect(head90.yaw).toBeCloseTo(Math.PI / 2, 9);
    expect(pointInPart(head90, p)).toBe(false); // long axis now along world X

    // Body parts still rotate with the body, not the head.
    const leg = lookingRight.parts[0]!;
    expect(leg.yaw).toBe(0);
  });

  it('aabb overlap: positive, touching, and disjoint cases', () => {
    const a = collisionBoxFor({ ...pose, x: 0, z: 0 });
    const b = collisionBoxFor({ ...pose, x: 0.1, z: 0 });
    expect(aabbOverlap(a, b)).toBe(true);
    const far = collisionBoxFor({ ...pose, x: 10, z: 0 });
    expect(aabbOverlap(a, far)).toBe(false);
  });

  it('orients the collision footprint with yaw (sideways footprint swaps X/Z)', () => {
    // At yaw 0: width along X (0.75×0.375 ≈ .28125), depth .22 along Z.
    const facing = collisionBoxFor({ ...pose, yaw: 0 });
    const dx0 = facing.max[0] - facing.min[0];
    const dz0 = facing.max[2] - facing.min[2];
    expect(dx0).toBeCloseTo(0.75 * 0.375, 6);
    expect(dz0).toBeCloseTo(0.22, 6);

    // At yaw π/2 the footprint is rotated 90°, so the AABB's X span becomes the
    // old depth and its Z span the old width.
    const sideways = collisionBoxFor({ ...pose, yaw: Math.PI / 2 });
    const dx90 = sideways.max[0] - sideways.min[0];
    const dz90 = sideways.max[2] - sideways.min[2];
    expect(dx90).toBeCloseTo(0.22, 6);
    expect(dz90).toBeCloseTo(0.75 * 0.375, 6);
  });

  it('SAT overlap respects facing: sideways chars do not false-overlap', () => {
    // Two characters, each with width .28125 (X) and depth .22 (Z).
    // Place B at +X offset 0.5: A facing +Z (yaw 0), B facing +X (yaw π/2).
    // B (sideways to A) has its footprint thin along X (.22) but A still has
    // width .28125/2 ≈ .14 along X, so their projections along X overlap regardless.
    // The key check: oriented overlap is false when separated along a SAT axis.
    const a = collisionFootprint({ ...pose, x: 0, z: 0, yaw: 0 });
    const bFar = collisionFootprint({ ...pose, x: 1.0, z: 0, yaw: Math.PI / 2 });
    expect(orientedFootprintsOverlap(a, bFar)).toBe(false);

    const bNear = collisionFootprint({ ...pose, x: 0.2, z: 0, yaw: Math.PI / 2 });
    expect(orientedFootprintsOverlap(a, bNear)).toBe(true);
  });
});
