import { describe, expect, it } from 'vitest';
import { World } from '../sim/world.ts';
import { flatMap } from '../sim/map.ts';
import type { InputState } from '../sim/protocol.ts';
import { LockstepMesh, stateChecksum } from './lockstep.ts';

const inputA: InputState = { moveX: 0, moveZ: 1, yaw: 0, sprint: false };
const inputB: InputState = { moveX: 1, moveZ: 0, yaw: 0, sprint: false };
const forward = new Map<number, InputState>([[0, inputA]]);

describe('LockstepMesh', () => {
  it('keeps two peers in lockstep (identical ticks + checksums)', () => {
    const map = flatMap(8, 8);
    const a = new LockstepMesh(new World({ seed: 1, map, playerCount: 2, enemyCount: 0, itemCount: 0 }), [0, 1]);
    const b = new LockstepMesh(new World({ seed: 1, map, playerCount: 2, enemyCount: 0, itemCount: 0 }), [0, 1]);

    for (let wall = 0; wall < 60; wall++) {
      const target = wall + 4;
      a.submit(0, target, inputA);
      a.submit(1, target, inputB); // B's input delivered to A
      b.submit(1, target, inputB);
      b.submit(0, target, inputA); // A's input delivered to B
      a.advance(wall);
      b.advance(wall);
      expect(a.currentTick).toBe(b.currentTick);
      expect(a.checksum()).toBe(b.checksum());
    }
    expect(a.snapshot()).toEqual(b.snapshot());
  });

  it('keeps advancing when a peer goes idle (neutral input)', () => {
    const map = flatMap(8, 8);
    const mesh = new LockstepMesh(new World({ seed: 3, map, playerCount: 2, enemyCount: 0, itemCount: 0 }), [0, 1]);
    let wall = 0;
    for (; wall < 20; wall++) {
      const target = wall + 4;
      mesh.submit(0, target, inputA);
      mesh.submit(1, target, inputB);
      mesh.advance(wall);
    }
    const tickBeforeIdle = mesh.currentTick;
    for (let i = 0; i < 30; i++, wall++) {
      mesh.submit(0, wall + 4, inputA); // only player 0 keeps sending; player 1 idle
      mesh.advance(wall);
    }
    expect(mesh.currentTick).toBeGreaterThan(tickBeforeIdle);
  });
});

describe('stateChecksum', () => {
  it('matches identical worlds and diverges on different positions', () => {
    const map = flatMap(8, 8);
    const a = new World({ seed: 5, map, enemyCount: 0, itemCount: 0 });
    const b = new World({ seed: 5, map, enemyCount: 0, itemCount: 0 });
    a.step(forward);
    b.step(forward);
    expect(stateChecksum(a)).toBe(stateChecksum(b));
    a.step(forward);
    expect(stateChecksum(a)).not.toBe(stateChecksum(b));
  });
});
