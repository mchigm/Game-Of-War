/**
 * Replicated-host coordinator — decentralized-multiplayer step 1 (transport-agnostic).
 *
 * Tracks per-peer heartbeats (`lastHeard`), holds the latest authoritative
 * `WorldState`, and elects the leader as the smallest responsive peer id. When the
 * current leader stops responding (silent > `timeoutMs`), every responsive peer
 * computes the same next leader; the one that wins calls `takeLatestState()` and
 * resumes the match from the stored state — "host as guest". No DOM/timers; the
 * caller supplies the clock so it is testable in node.
 *
 * Known follow-up (step 2 / lockstep): a *smaller* former leader that wakes later
 * would still compute itself as leader (split-brain); step 2's tick-sequenced
 * inputs + checksums resolve this. For step 1 the idle leader simply stops
 * producing, and the remaining responsive peers take over.
 */

import type { WorldState } from '../sim/world.ts';

export interface ReplicatedHostOptions {
  timeoutMs?: number;
  now?: () => number;
  initialState?: WorldState;
}

export class ReplicatedHost {
  private readonly heard = new Map<string, number>(); // peerId -> lastHeard
  private latest: { tick: number; state: WorldState } | null = null;
  private leader: string;
  private readonly timeoutMs: number;
  private readonly now: () => number;

  constructor(
    private readonly selfId: string,
    options: ReplicatedHostOptions = {},
  ) {
    this.timeoutMs = options.timeoutMs ?? 2000;
    this.now = options.now ?? Date.now;
    this.leader = selfId;
    if (options.initialState) this.latest = { tick: options.initialState.tick, state: options.initialState };
  }

  get leaderId(): string {
    return this.leader;
  }

  get isLeader(): boolean {
    return this.leader === this.selfId;
  }

  /** Mark a peer as heard-from (heartbeat). */
  heartbeat(peerId: string, t = this.now()): void {
    this.heard.set(peerId, t);
  }

  /** Receive a state from another peer (also marks them heard). */
  recordState(peerId: string, state: WorldState, t = this.now()): void {
    this.heard.set(peerId, t);
    if (!this.latest || state.tick >= this.latest.tick) this.latest = { tick: state.tick, state };
  }

  /** Record our own authoritative state (we are the producer). */
  setOwnState(state: WorldState): void {
    if (!this.latest || state.tick >= this.latest.tick) this.latest = { tick: state.tick, state };
  }

  /** Peer ids responsive within the timeout (always includes self). */
  responsive(t = this.now()): string[] {
    const ids = [this.selfId];
    for (const [id, at] of this.heard) if (t - at <= this.timeoutMs) ids.push(id);
    return ids;
  }

  /**
   * Advance time; if the leader is no longer responsive, elect the smallest
   * responsive peer. Returns true when *self* just became the leader.
   */
  advance(t = this.now()): boolean {
    const next = this.responsive(t).reduce((a, b) => (a < b ? a : b));
    if (next === this.leader) return false;
    this.leader = next;
    return next === this.selfId;
  }

  /** Latest authoritative state to resume from on promotion (may be null). */
  takeLatestState(): WorldState | null {
    return this.latest ? this.latest.state : null;
  }
}
