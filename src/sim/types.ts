export type EntityKind = 'player' | 'enemy' | 'item';

/** Minimal state shared between the sim worker and the renderer. */
export interface EntitySnapshot {
  id: number;
  kind: EntityKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  alive: boolean;
}
