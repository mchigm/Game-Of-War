import type { InputState } from '../sim/protocol.ts';
import type { EntitySnapshot } from '../sim/types.ts';

/** Client → host: a player's input for the authoritative world. */
export interface NetInput {
  k: 'in';
  playerId: number;
  input: InputState;
}

/** Host → all: authoritative world snapshot. */
export interface NetSnapshot {
  k: 'snap';
  tick: number;
  score: number;
  scores: number[];
  entities: EntitySnapshot[];
}

/** Host → one peer: the peer's assigned player slot (-1 = spectator). */
export interface NetAssign {
  k: 'asgn';
  playerId: number;
}

export type WireMessage = NetInput | NetSnapshot | NetAssign;
