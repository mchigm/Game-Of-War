import type { CameraPose } from './camera.ts';
import type { MapDef } from '../sim/map.ts';

export interface RenderEntity {
  id: number;
  pos: [number, number, number];
  yaw: number;
  scale: number;
  color: [number, number, number];
  /** Optional model asset id (e.g. 'player' | 'enemy' | 'item'). */
  model?: string;
  /** Drawn item attached at a hand anchor (player-local Y-up, +Z forward). */
  held?: { model: string; anchor: [number, number, number] } | null;
}

export interface RenderFrame {
  camera: CameraPose;
  entities: RenderEntity[];
}

export interface DebugBox {
  id: number;
  center: [number, number, number];
  size: [number, number, number];
  /** Body yaw (radians) — rotates the wireframe box about Y. Undefined = axis-aligned. */
  yaw?: number;
  /** Wireframe colour (0..1 RGB). Undefined = magenta. */
  color?: [number, number, number];
}

export type RendererBackend = 'webgpu' | 'webgl2';

export interface Renderer {
  readonly backend: RendererBackend;
  /** (Re)build static map geometry (tile ground + instanced walls/cover). */
  setMap(map: MapDef): void;
  resize(width: number, height: number): void;
  render(frame: RenderFrame): void;
  /** Draw/update wireframe debug boxes (collision boxes); pass [] to clear. */
  setDebugBoxes(boxes: DebugBox[]): void;
  dispose(): void;
}
