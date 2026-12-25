import type { InputState } from '../sim/protocol.ts';
import type { EntitySnapshot } from '../sim/types.ts';
import type { HeldSummary, Slot } from '../sim/items.ts';
import type { WorldState } from '../sim/world.ts';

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
  /** Held-item summary per player (renderer hand model + HUD). */
  held?: HeldSummary[];
}

/** Host → one peer: the peer's assigned player slot (-1 = spectator). */
export interface NetAssign {
  k: 'asgn';
  playerId: number;
}

/** Client → host: a Text-window chat line (public or to a player slot). */
export interface NetTextUp {
  k: 'txt';
  to: 'all' | number;
  body: string;
}/** Client → host: move an item between inventory slots (IM drag & drop). */
export interface NetInvMove {
  k: 'inv';
  playerId: number;
  from: Slot;
  to: Slot;
}

/** Host → peers: a stamped chat line (public or to one player's peer). */
export interface NetChat {
  k: 'chat';
  from: number; // player slot; -1 = spectator
  fromPeer: string;
  to: 'all' | number;
  body: string;
  ts: number;
}

/** Broadcast: heartbeat + latest authoritative world state (for migration). */
export interface NetState {
  k: 'state';
  tick: number;
  state: WorldState;
}

export type WireMessage = NetInput | NetSnapshot | NetAssign | NetState | NetTextUp | NetChat | NetInvMove;
