/**
 * Asset manifest — the single source of truth for what the engine loads.
 * Everything here derives from `assets-src/` via the generated catalog
 * (tools/scan-assets.mjs): drop a file into `assets-src/audio|models|ui`,
 * run `pnpm assets` (or restart `pnpm dev`), and the names below resolve
 * automatically. See AUTHORING.md for the drop-in naming contract.
 */

import { ASSET_FILES, RESOLVED_ASSETS } from './manifest.generated.ts';

export { ASSET_FILES, RESOLVED_ASSETS };

export type EntityModel = 'player' | 'enemy' | 'item';

export interface ModelAsset {
  /** File under MODEL_BASE_URL (`.gltf` or `.glb`). */
  file: string;
  /** AnimationGroup names to auto-play looped on load (empty = none). */
  animations: string[];
}

export const MODEL_BASE_URL = `${import.meta.env.BASE_URL}assets/models`;

export const MODEL_ASSETS: Record<EntityModel, ModelAsset> = {
  player: { file: RESOLVED_ASSETS.models.player, animations: [] },
  enemy: { file: RESOLVED_ASSETS.models.enemy, animations: [] },
  item: { file: RESOLVED_ASSETS.models.item, animations: [] },
};

export interface AudioAsset {
  /** File under AUDIO_BASE_URL (`.wav` from Pyxel, or `.ogg`/`.mp3` from a DAW). */
  file: string;
}

export const AUDIO_BASE_URL = `${import.meta.env.BASE_URL}assets/audio`;

export const AUDIO_ASSETS: Record<string, AudioAsset> = {
  music: { file: RESOLVED_ASSETS.music },
  pickup: { file: RESOLVED_ASSETS.pickup },
};
