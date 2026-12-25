/**
 * Lockstep mesh — decentralized-multiplayer step 2 (transport-agnostic, pure).
 *
 * Every peer runs the same deterministic `World` from tick-sequenced inputs that
 * are broadcast to all peers. A peer submits input `inputDelay` ticks ahead; the
 * scheduler steps each tick once *all* players' inputs are present, or — if a
 * peer goes idle and the tick passes its deadline (`maxLag`) — with a neutral
 * input for the missing player, so an idle peer never blocks the match. No
 * leader; every peer is a "microserver".
 *
 * `stateChecksum()` is a deterministic, position-quantized hash for cross-peer
 * resync detection (cross-browser float drift is tolerated by quantization;
 * a full resync/rollback flow is the browser-adapter layer).
 */

import type { World } from '../sim/world.ts';
import type { InputState } from '../sim/protocol.ts';

export const NEUTRAL_INPUT: InputState = { moveX: 0, moveZ: 0, yaw: 0, sprint: false };

export class LockstepMesh {
  private readonly inputs = new Map<number, Map<number, InputState>>(); // tick -> playerId -> input
  private nextTick: number;

  constructor(
    private readonly world: World,
    private readonly playerIds: number[],
    private readonly inputDelay = 4,
    private readonly maxLag = 8,
  ) {
    this.nextTick = world.currentTick + 1;
  }

  get currentTick(): number {
    return this.world.currentTick;
  }

  snapshot() {
    return this.world.snapshot();
  }

  /** Target tick for the next input this peer should broadcast (sent ahead). */
  targetTick(): number {
    return this.currentTick + 1 + this.inputDelay;
  }

  /** Buffer a player's input for a target tick (from self or another peer). */
  submit(playerId: number, targetTick: number, input: InputState): void {
    let m = this.inputs.get(targetTick);
    if (!m) {
      m = new Map();
      this.inputs.set(targetTick, m);
    }
    m.set(playerId, input);
  }

  /**
   * Step every tick that is fully buffered, or past its deadline (`nowTick` is
   * the caller's monotonically-increasing tick clock). Missing inputs become
   * neutral so an idle peer never blocks. Returns the number of ticks stepped.
   */
  advance(nowTick: number): number {
    let stepped = 0;
    for (let guard = 0; guard < 10000; guard++) {
      const T = this.nextTick;
      const byPlayer = this.inputs.get(T);
      const complete = byPlayer !== undefined && this.playerIds.every((id) => byPlayer.has(id));
      const overdue = T + this.maxLag <= nowTick;
      if (!complete && !overdue) break;
      this.inputs.delete(T);
      const m = new Map<number, InputState>();
      for (const id of this.playerIds) m.set(id, byPlayer?.get(id) ?? NEUTRAL_INPUT);
      this.world.step(m);
      this.nextTick++;
      stepped++;
    }
    return stepped;
  }

  /** Deterministic quantized state hash for resync detection. */
  checksum(): string {
    return stateChecksum(this.world);
  }
}

function fnv1a(bytes: number[]): number {
  let h = 0x811c9dc5;
  for (const b of bytes) {
    h ^= b & 0xff;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function push32(bytes: number[], n: number): void {
  const v = n >>> 0;
  bytes.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
}

export function stateChecksum(world: World): string {
  const s = world.serializeState();
  const bytes: number[] = [];
  push32(bytes, s.tick);
  push32(bytes, s.seed);
  for (const e of s.entities) {
    push32(bytes, e.id);
    push32(bytes, Math.round(e.x * 1000));
    push32(bytes, Math.round(e.y * 1000));
    push32(bytes, Math.round(e.z * 1000));
    push32(bytes, Math.round(e.yaw * 1000));
    bytes.push(e.kind.charCodeAt(0));
  }
  for (const [id, score] of s.scores) {
    push32(bytes, id);
    push32(bytes, score);
  }
  // Inventory + held-item state machine (slot contents, uses, phase, timers).
  for (const inv of s.inventories ?? []) {
    push32(bytes, inv.playerId);
    for (const slot of ['primary', 'secondary', 'special', 'alternative'] as const) {
      const inst = inv.slots[slot];
      if (!inst) {
        push32(bytes, 0);
      } else {
        for (let i = 0; i < inst.defId.length; i++) bytes.push(inst.defId.charCodeAt(i));
        push32(bytes, inst.uses);
      }
    }
    push32(bytes, inv.selected === 'primary' ? 0 : 1);
    push32(bytes, inv.drawn === 'none' ? 0 : inv.drawn === 'primary' ? 1 : inv.drawn === 'secondary' ? 2 : 3);
    const phaseIndex = ['holstered', 'drawing', 'ready', 'using', 'recovering', 'holstering'].indexOf(inv.phase);
    push32(bytes, phaseIndex);
    push32(bytes, inv.phaseTicks);
  }
  return fnv1a(bytes).toString(16).padStart(8, '0');
}
