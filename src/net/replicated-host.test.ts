import { describe, expect, it } from 'vitest';
import { ReplicatedHost } from './replicated-host.ts';
import { World } from '../sim/world.ts';
import { flatMap } from '../sim/map.ts';
import type { InputState } from '../sim/protocol.ts';

const input = new Map<number, InputState>([[0, { moveX: 0, moveZ: 1, yaw: 0, sprint: false }]]);

describe('ReplicatedHost (heartbeat + promotion)', () => {
  it('elects the smallest peer, then promotes on leader silence and resumes state', () => {
    let now = 0;
    const clock = (): number => now;
    const map = flatMap(8, 8);

    const w = new World({ seed: 5, map, enemyCount: 0, itemCount: 0 });
    for (let i = 0; i < 10; i++) w.step(input);
    const state10 = w.serializeState();

    const a = new ReplicatedHost('a', { now: clock, initialState: state10 });
    const b = new ReplicatedHost('b', { now: clock });
    const c = new ReplicatedHost('c', { now: clock });

    // leader a broadcasts; b and c record the state (and a's heartbeat).
    a.setOwnState(state10);
    b.recordState('a', state10, 0);
    c.recordState('a', state10, 0);

    expect(a.advance(0)).toBe(false); // a is smallest → stays leader
    expect(b.advance(0)).toBe(false); // b elects a
    expect(c.advance(0)).toBe(false); // c elects a
    expect(a.leaderId).toBe('a');
    expect(b.leaderId).toBe('a');
    expect(c.leaderId).toBe('a');

    // a goes idle; b and c keep in touch with each other.
    now = 2500;
    b.heartbeat('c', 2500);
    c.heartbeat('b', 2500);
    now = 3000; // a last heard at t=0 → stale beyond the 2s timeout

    expect(b.advance(3000)).toBe(true); // b (smallest responsive) promotes
    expect(c.advance(3000)).toBe(false); // c agrees the leader is b
    expect(b.isLeader).toBe(true);
    expect(b.leaderId).toBe('b');
    expect(c.leaderId).toBe('b');

    // resume from the last authoritative state and keep simulating.
    const latest = b.takeLatestState();
    expect(latest).not.toBeNull();
    expect(latest!.tick).toBe(10);
    const resumed = World.deserialize(latest!, map);
    resumed.step(input);
    expect(resumed.currentTick).toBe(11);
  });

  it('keeps a smaller responsive peer as leader and ignores stale larger ids', () => {
    let now = 0;
    const clock = (): number => now;
    const z = new ReplicatedHost('z', { now: clock });
    z.heartbeat('a', 0);
    expect(z.advance(0)).toBe(false); // a is smaller than z → z follows a
    expect(z.leaderId).toBe('a');
    expect(z.isLeader).toBe(false);
  });
});
