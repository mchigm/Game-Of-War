/**
 * Item art resolution for inventory tiles: 2-D side-view silhouette (used as
 * a CSS mask → tinted shadow) + a full-colour icon.
 *
 * Base resolution comes from the drop-in asset catalog
 * (`assets-src/ui/items/<id>.shape.svg` / `<id>.icon.svg`); mods may register
 * overrides at runtime via `registerItemArt` (resource changes need no code
 * change). Browser-only module (imports the asset manifest).
 */

import { itemArtFor } from '../assets/manifest.ts';

export interface ItemArt {
  shape: string | null;
  icon: string | null;
}

const overrides = new Map<string, ItemArt>();

export function registerItemArt(id: string, art: ItemArt): void {
  overrides.set(id, art);
}

/** Resolved art for an item id (mod override wins, then the drop-in catalog). */
export function itemArt(id: string): ItemArt {
  const base = itemArtFor(id);
  const mod = overrides.get(id);
  return {
    shape: mod?.shape ?? base.shape,
    icon: mod?.icon ?? base.icon,
  };
}
