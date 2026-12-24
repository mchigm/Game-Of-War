import type { EntitySnapshot } from './types.ts';

/** Input from a player, expressed in view space (moveX strafe, moveZ forward). */
export interface InputState {
  moveX: number;
  moveZ: number;
  yaw: number;
  sprint: boolean;
}

export interface InitMessage {
  type: 'init';
  seed: number;
  playerCount?: number;
}

export interface InputMessage {
  type: 'input';
  playerId: number;
  input: InputState;
}

export type WorkerIn = InitMessage | InputMessage;

export interface ReadyMessage {
  type: 'ready';
}

export interface SnapshotMessage {
  type: 'snapshot';
  tick: number;
  /** Total pickups across all players. */
  score: number;
  /** Per-player score, indexed by player id. */
  scores: number[];
  entities: EntitySnapshot[];
}

export type WorkerOut = ReadyMessage | SnapshotMessage;
