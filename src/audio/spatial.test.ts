import { describe, expect, it } from 'vitest';
import {
  azimuthDeg,
  distance,
  distanceGain,
  MAX_CHANNELS,
  surroundMix,
  type ListenerPose,
  type Vec3,
} from './spatial.ts';

const listener: ListenerPose = {
  position: { x: 0, y: 0, z: 0 },
  forward: { x: 0, y: 0, z: 1 }, // facing +Z
  up: { x: 0, y: 1, z: 0 },
};

const at = (x: number, z: number, y = 0): Vec3 => ({ x, y, z });

describe('azimuthDeg', () => {
  it('resolves cardinal directions', () => {
    expect(azimuthDeg(listener, at(0, 1))).toBeCloseTo(0); // ahead
    expect(azimuthDeg(listener, at(1, 0))).toBeCloseTo(90); // right
    expect(azimuthDeg(listener, at(-1, 0))).toBeCloseTo(-90); // left
    expect(azimuthDeg(listener, at(0, -1))).toBeCloseTo(180); // behind
  });

  it('is relative to the listener forward (yaw)', () => {
    const turned: ListenerPose = {
      ...listener,
      forward: { x: 1, y: 0, z: 0 }, // facing +X (right)
    };
    // A source ahead of the turned listener (+X) is 0°; the old "ahead" (+Z) is now −90°.
    expect(azimuthDeg(turned, at(1, 0))).toBeCloseTo(0);
    expect(azimuthDeg(turned, at(0, 1))).toBeCloseTo(-90);
  });
});

describe('distance / distanceGain', () => {
  it('computes 3D distance', () => {
    expect(distance(listener, at(3, 4))).toBeCloseTo(5);
    expect(distance(listener, at(1, 2, 2))).toBeCloseTo(3);
  });

  it('attenuates by inverse distance and clamps', () => {
    expect(distanceGain(0)).toBe(1);
    expect(distanceGain(1)).toBe(1);
    expect(distanceGain(11)).toBeCloseTo(1 / 11);
    expect(distanceGain(60)).toBe(0); // at max
    expect(distanceGain(1000)).toBe(0); // beyond max
    expect(distanceGain(Number.NaN)).toBe(0);
  });
});

describe('surroundMix', () => {
  it('pans to the front speakers', () => {
    const front = surroundMix(0, 1);
    expect(front.center).toBeCloseTo(1);
    expect(front.left).toBeCloseTo(0);
    expect(front.right).toBeCloseTo(0);

    const right = surroundMix(90, 1);
    expect(right.right).toBeCloseTo(1);
    expect(right.center).toBeCloseTo(0);

    const left = surroundMix(-90, 1);
    expect(left.left).toBeCloseTo(1);
    expect(left.center).toBeCloseTo(0);
  });

  it('splits diagonals constant-power across center + side', () => {
    const m = surroundMix(45, 1);
    expect(m.center).toBeCloseTo(Math.SQRT1_2);
    expect(m.right).toBeCloseTo(Math.SQRT1_2);
    expect(m.left).toBeCloseTo(0);
  });

  it('folds rear directions to the nearest side', () => {
    expect(surroundMix(135, 1).right).toBeCloseTo(1);
    expect(surroundMix(-135, 1).left).toBeCloseTo(1);
    expect(surroundMix(180, 1).right).toBeCloseTo(1);
  });

  it('scales everything by gain and sends a fixed LFE fraction', () => {
    const m = surroundMix(0, 0.5);
    expect(m.center).toBeCloseTo(0.5);
    expect(m.lfe).toBeCloseTo(0.25);
  });
});

it('exposes a 4-channel (3.1) cap', () => {
  expect(MAX_CHANNELS).toBe(4);
});
