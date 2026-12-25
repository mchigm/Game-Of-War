/**
 * Inspection tile definitions + pure formatting (the little tiles under an
 * item: ammo / heat / barrel).
 *
 * Reserved for on-top development: `registerInspections` lets mods add or
 * replace inspection tiles per item; the tile presentation in
 * `src/inventory/ui.ts` reads only these defs + the instance stats. Values are
 * static (seeded from `ItemDef.defaultStats`) until the live-stats issue #26.
 */

import type { ItemStats } from '../sim/items.ts';

export type InspectionTone = 'black' | 'heat';
export type InspectionTier = 'overview' | 'brief' | 'accurate';

export interface InspectionDef {
  /** Stat key / tile id, e.g. `ammo`, `heat`, `barrel`. */
  id: string;
  label: string;
  tone: InspectionTone;
  kind: 'count' | 'state' | 'heat';
  /** `count` kind: stat key holding the max (defaults to `ammoMax`). */
  totalKey?: string;
  /** `state` kind: ordered state labels (defaults to `['new', 'used', 'faulty', 'broken', 'suffocated']`). */
  states?: string[];
  /** `heat` kind: reveal timings — brief after ~2 s, accurate after ~5 s. */
  tierTimes?: { briefMs: number; accurateMs: number };
}

export const DEFAULT_BARREL_STATES = ['new', 'used', 'faulty', 'broken', 'suffocated'] as const;
export const DEFAULT_HEAT_TIERS = { briefMs: 2000, accurateMs: 5000 };

const registry = new Map<string, InspectionDef[]>();

export function registerInspections(defId: string, defs: InspectionDef[]): void {
  registry.set(defId, defs);
}

export function inspectionsFor(defId: string): InspectionDef[] {
  return registry.get(defId) ?? [];
}

/** The reveal tier reached after `elapsedMs` (heat tiles are progressive). */
export function inspectTier(def: InspectionDef, elapsedMs: number): InspectionTier {
  if (def.kind !== 'heat') return 'overview';
  const t = def.tierTimes ?? DEFAULT_HEAT_TIERS;
  if (elapsedMs >= t.accurateMs) return 'accurate';
  if (elapsedMs >= t.briefMs) return 'brief';
  return 'overview';
}

/** Full reveal text for a tile at a given elapsed hover/click time. */
export function inspectReveal(def: InspectionDef, stats: ItemStats, elapsedMs: number): string {
  switch (def.kind) {
    case 'count': {
      const value = stats[def.id] ?? 0;
      const total = stats[def.totalKey ?? 'ammoMax'] ?? value;
      return `${String(value)} / ${String(total)}`;
    }
    case 'state': {
      const states = def.states ?? DEFAULT_BARREL_STATES;
      const raw = stats[def.id];
      if (typeof raw === 'string' && (states as readonly string[]).includes(raw)) return raw;
      return states[0] ?? 'new';
    }
    case 'heat': {
      const raw = stats[def.id];
      const temp = typeof raw === 'number' ? raw : undefined;
      if (temp === undefined) return 'no heat information';
      const tier = inspectTier(def, elapsedMs);
      if (tier === 'overview') return 'hot';
      if (tier === 'brief') return `~${Math.round(temp)} °C`;
      return `${temp.toFixed(1)} °C`;
    }
  }
}

export type HeatLevel = 'cool' | 'warm' | 'hot';

/** Glow level for a heat tile (red → orange → yellow scale). */
export function heatLevel(temp: number | undefined): HeatLevel {
  if (temp === undefined) return 'cool';
  if (temp < 40) return 'cool';
  if (temp < 70) return 'warm';
  return 'hot';
}

// ---------------------------------------------------------------------------
// Default item inspection registrations (static values until issue #26).
// The AK-47 currently has NO heat tile — `heat` is reserved for later items.
// ---------------------------------------------------------------------------

registerInspections('ak47', [
  { id: 'ammo', label: 'ammo', tone: 'black', kind: 'count', totalKey: 'ammoMax' },
  { id: 'barrel', label: 'barrel', tone: 'black', kind: 'state', states: [...DEFAULT_BARREL_STATES] },
]);
