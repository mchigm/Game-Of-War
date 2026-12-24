import type { EntitySnapshot } from './types.ts';
import type { MapJson } from './gowmap.ts';
import type { WorldState } from './world.ts';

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
  /** Map to simulate on (JSON form). Absent → flat arena. */
  map?: MapJson;
  enemyCount?: number;
  itemCount?: number;
}

export interface InputMessage {
  type: 'input';
  playerId: number;
  input: InputState;
}

export interface GetStateMessage {
  type: 'get-state';
}

export interface RestoreStateMessage {
  type: 'restore-state';
  state: WorldState;
}

/** Freeze the simulation (e.g. while the integrated menu is open). */
export interface PauseMessage {
  type: 'pause';
}

export interface ResumeMessage {
  type: 'resume';
}

export type WorkerIn =
  | InitMessage
  | InputMessage
  | GetStateMessage
  | RestoreStateMessage
  | PauseMessage
  | ResumeMessage;

export interface ReadyMessage {
  type: 'ready';
}

export interface StateMessage {
  type: 'state';
  state: WorldState;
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

export type WorkerOut = ReadyMessage | SnapshotMessage | StateMessage;
