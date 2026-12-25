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

// ---------------------------------------------------------------------------
// UI assets (drop-in): anything in assets-src/ui is copied to public/assets/ui
// and listed in ASSET_FILES.ui. Item art for the inventory tiles follows the
// naming contract `<id>.shape.svg` (single-colour 2-D silhouette, used as a
// CSS mask) and `<id>.icon.svg` (full-colour icon). Dropping a file in and
// re-scanning is enough — no code change required (mods may also register art
// at runtime via src/inventory/art.ts).
// ---------------------------------------------------------------------------

export const UI_BASE_URL = `${import.meta.env.BASE_URL}assets/ui`;

/** Absolute URL of a UI asset by its catalog name, or null when absent. */
export function resolveUiAsset(name: string): string | null {
  return ASSET_FILES.ui.includes(name) ? `${UI_BASE_URL}/${name}` : null;
}

/** Resolved inventory-tile art for an item id (shape = silhouette, icon = colour). */
export function itemArtFor(id: string): { shape: string | null; icon: string | null } {
  return {
    shape: resolveUiAsset(`${id}.shape.svg`),
    icon: resolveUiAsset(`${id}.icon.svg`),
  };
}
