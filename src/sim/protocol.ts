import type { EntitySnapshot } from './types.ts';
import type { MapJson } from './gowmap.ts';
import type { WorldState } from './world.ts';
import type { AfterSpecial, HeldSummary, Slot } from './items.ts';

/** Input from a player, expressed in view space (moveX strafe, moveZ forward). */
export interface InputState {
  moveX: number;
  moveZ: number;
  yaw: number;
  sprint: boolean;
  /**
   * Item controls are held levels (never edge events): the sim detects
   * press/hold/release itself, so repeats or dropped ticks are harmless and
   * charging / hold-to-use work for future behaviours.
   */
  draw?: boolean; // Q — toggle draw / holster
  cycle?: boolean; // Tab — cycle primary ↔ secondary
  use?: boolean; // LMB — use the drawn item (held)
  special?: boolean; // Space — auto-draw + use the special when eligible
  /** Local preference: what to do after the special finishes (default holster). */
  afterSpecial?: AfterSpecial;
}

export interface InitMessage {
  type: 'init';
  seed: number;
  playerCount?: number;
  /** Map to simulate on (JSON form). Absent → flat arena. */
  map?: MapJson;
  enemyCount?: number;
  itemCount?: number;
  /** Starting inventory per slot (item def ids); absent → DEFAULT_LOADOUT. */
  loadout?: Partial<Record<Slot, string>>;
  afterSpecial?: AfterSpecial;
}

export interface InputMessage {
  type: 'input';
  playerId: number;
  input: InputState;
}

/** Move an item between inventory slots (drag & drop in the IM Items pane). */
export interface InventoryMoveMessage {
  type: 'inventory-move';
  playerId: number;
  from: Slot;
  to: Slot;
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
  | InventoryMoveMessage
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
  /** Held-item summary per player (renderer hand model + HUD). */
  held: HeldSummary[];
}

export type WorkerOut = ReadyMessage | SnapshotMessage | StateMessage;
