/**
 * Asset manifest — the single source of truth for what the engine loads.
 * Author the files in `assets-src/` (or external tools), run `pnpm assets`,
 * and the files land in `public/assets/` under the exact names below.
 * See AUTHORING.md for the drop-in contract.
 */

export type EntityModel = 'player' | 'enemy' | 'item';

export interface ModelAsset {
  /** File under MODEL_BASE_URL (`.gltf` or `.glb`). */
  file: string;
  /** AnimationGroup names to auto-play looped on load (empty = none). */
  animations: string[];
}

export const MODEL_BASE_URL = `${import.meta.env.BASE_URL}assets/models`;

export const MODEL_ASSETS: Record<EntityModel, ModelAsset> = {
  player: { file: 'player.gltf', animations: [] },
  enemy: { file: 'enemy.gltf', animations: [] },
  item: { file: 'item.gltf', animations: [] },
};

export interface AudioAsset {
  /** File under AUDIO_BASE_URL (`.wav` from Pyxel, or `.ogg`/`.mp3` from a DAW). */
  file: string;
}

export const AUDIO_BASE_URL = `${import.meta.env.BASE_URL}assets/audio`;

export const AUDIO_ASSETS: Record<string, AudioAsset> = {
  music: { file: 'adventure.mp3' },
  pickup: { file: 'pickup.wav' },
};
