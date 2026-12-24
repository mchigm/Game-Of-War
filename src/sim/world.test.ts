import { describe, expect, it } from 'vitest';
import { World } from './world.ts';
import type { InputState } from './protocol.ts';

const noInput = new Map<number, InputState>();

describe('World', () => {
  it('is deterministic for a fixed seed', () => {
    const a = new World({ seed: 123 });
    const b = new World({ seed: 123 });
    for (let i = 0; i < 60; i++) {
      a.step(noInput);
      b.step(noInput);
    }
    expect(a.snapshot()).toEqual(b.snapshot());
  });

  it('never overwrites player entities with enemy/item ids', () => {
    // Players occupy ids 0..playerCount-1; enemy/item ids must start after them
    // (regression: enemies used to start at id 1 and clobber player slot 1).
    const w = new World({ seed: 7, playerCount: 4, enemyCount: 3, itemCount: 5 });
    const snap = w.snapshot();
    const ids = new Set(snap.map((e) => e.id));
    expect(ids.size).toBe(snap.length);
    expect(snap.filter((e) => e.kind === 'player')).toHaveLength(4);
    expect(snap.filter((e) => e.kind === 'enemy')).toHaveLength(3);
    expect(snap.filter((e) => e.kind === 'item')).toHaveLength(5);
  });

  it('moves the player forward on forward input', () => {
    const w = new World({ seed: 1, enemyCount: 0, itemCount: 0 });
    const startZ = w.snapshot().find((e) => e.id === 0)?.z ?? 0;
    const forward = new Map<number, InputState>([[0, { moveX: 0, moveZ: 1, yaw: 0, sprint: false }]]);
    for (let i = 0; i < 30; i++) w.step(forward);
    const endZ = w.snapshot().find((e) => e.id === 0)?.z ?? 0;
    expect(endZ).toBeGreaterThan(startZ);
  });

  it('scores when a player reaches an item', () => {
    const w = new World({ seed: 1, enemyCount: 0, itemCount: 0 });
    w.spawnItem(1, 0);
    expect(w.scoreValue).toBe(0);
    w.step(noInput);
    expect(w.scoreValue).toBe(1);
    expect(w.getScores()[0]).toBe(1);
  });

  it('supports multiple independently controlled players', () => {
    const w = new World({ seed: 2, playerCount: 2, enemyCount: 0, itemCount: 0 });
    const ids = w.snapshot().filter((e) => e.kind === 'player').map((e) => e.id);
    expect(ids.sort()).toEqual([0, 1]);

    const start0 = w.snapshot().find((e) => e.id === 0)!;
    const start1 = w.snapshot().find((e) => e.id === 1)!;
    expect(start0.x).not.toBe(start1.x);

    // player 0 moves forward (+Z), player 1 strafes right (screen-right = -X).
    const inputs = new Map<number, InputState>([
      [0, { moveX: 0, moveZ: 1, yaw: 0, sprint: false }],
      [1, { moveX: 1, moveZ: 0, yaw: 0, sprint: false }],
    ]);
    for (let i = 0; i < 30; i++) w.step(inputs);

    const end0 = w.snapshot().find((e) => e.id === 0)!;
    const end1 = w.snapshot().find((e) => e.id === 1)!;
    expect(end0.z).toBeGreaterThan(start0.z);
    expect(end1.x).toBeLessThan(start1.x);
  });
});
