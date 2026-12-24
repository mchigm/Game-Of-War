import { describe, expect, it } from 'vitest';
import { World } from './world.ts';
import { flatMap } from './map.ts';
import type { InputState } from './protocol.ts';

const forward = new Map<number, InputState>([[0, { moveX: 0, moveZ: 1, yaw: 0, sprint: false }]]);

describe('World state (de)serialization', () => {
  it('resumes a world with identical future snapshots', () => {
    const map = flatMap(8, 8);
    const a = new World({ seed: 5, map, enemyCount: 2, itemCount: 2 });
    for (let i = 0; i < 10; i++) a.step(forward);
    const b = World.deserialize(a.serializeState(), map);
    expect(b.currentTick).toBe(10);
    for (let i = 0; i < 20; i++) {
      a.step(forward);
      b.step(forward);
    }
    expect(b.snapshot()).toEqual(a.snapshot());
    expect(b.getScores()).toEqual(a.getScores());
  });

  it('round-trips the RNG stream (item respawn determinism)', () => {
    const map = flatMap(8, 8);
    const a = new World({ seed: 9, map, enemyCount: 0, itemCount: 1 });
    for (let i = 0; i < 15; i++) a.step(forward);
    const b = World.deserialize(a.serializeState(), map);
    for (let i = 0; i < 15; i++) {
      a.step(forward);
      b.step(forward);
    }
    expect(b.snapshot()).toEqual(a.snapshot());
  });

  it('rejects a mismatched map id', () => {
    const map = flatMap(8, 8);
    const a = new World({ seed: 5, map, enemyCount: 0, itemCount: 0 });
    const state = a.serializeState();
    expect(() => World.deserialize(state, flatMap(8, 8, 1, 'other'))).toThrow(/map/);
  });
});
