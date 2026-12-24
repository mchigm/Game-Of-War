import type { CameraPose } from './camera.ts';

export interface RenderEntity {
  id: number;
  pos: [number, number, number];
  yaw: number;
  scale: number;
  color: [number, number, number];
  /** Optional model asset id (e.g. 'player' | 'enemy' | 'item'). */
  model?: string;
}

export interface RenderFrame {
  camera: CameraPose;
  entities: RenderEntity[];
}

export type RendererBackend = 'webgpu' | 'webgl2';

export interface Renderer {
  readonly backend: RendererBackend;
  resize(width: number, height: number): void;
  render(frame: RenderFrame): void;
  dispose(): void;
}
