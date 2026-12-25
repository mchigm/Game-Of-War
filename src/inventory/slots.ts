/**
 * Inventory slot registry (pure) — the layout of the IM Items pane and the
 * placement rules behind it.
 *
 * Reserved for on-top development: mods may read/register slot definitions and
 * placement policies (see `registerSlotPlacementPolicy`); per-slot size limits
 * (issue #24) and item dimensions (issue #25) plug into `canPlaceIn` later.
 * The optional-hand "alternative" slot models the off-hand (issue #28).
 */

import { fitsSlot, type ItemDef, type Slot } from '../sim/items.ts';

export type SlotKind = 'hand' | 'supplementary' | 'application';
export type Handedness = 'right' | 'left';
export type CarrierId = 'vest' | 'coat' | 'applique-vest' | 'armbag' | 'trousers' | 'belt';

export interface SlotDef {
  /** Stable slot id (e.g. `primary`, `supp-primary`, `app1`). */
  id: string;
  kind: SlotKind;
  label: string;
  /** Hand that uses this slot (hand slots only). */
  hand?: Handedness;
  /** Wearable carrier that provides the slot (body slots only). */
  carrier?: CarrierId;
  /** Reserved: per-slot size limits (issue #24) — not enforced yet. */
  sizeLimit?: { min?: number; max?: number };
  /** Hand slot this body slot supplements (supplementary slots only). */
  supplements?: Slot;
}

export const CARRIER_LABELS: Record<CarrierId, string> = {
  vest: 'Vest',
  coat: 'Coat',
  'applique-vest': 'Appliqué vest',
  armbag: 'Armbag',
  trousers: 'Trousers',
  belt: 'Belt',
};

export const SLOT_DEFS: readonly SlotDef[] = [
  // Hand slots (right-hander default; mirrored by the handedness issue #28).
  { id: 'primary', kind: 'hand', label: 'Primary', hand: 'right' },
  { id: 'secondary', kind: 'hand', label: 'Secondary', hand: 'right' },
  { id: 'special', kind: 'hand', label: 'Special', hand: 'right' },
  { id: 'alternative', kind: 'hand', label: 'Alternative', hand: 'left', sizeLimit: { max: 3 } },
  // Supplementary slots — on the vest, shared by both hands (no per-hand split).
  { id: 'supp-primary', kind: 'supplementary', label: 'Supp. primary', carrier: 'vest', supplements: 'primary' },
  { id: 'supp-secondary', kind: 'supplementary', label: 'Supp. secondary', carrier: 'vest', supplements: 'secondary' },
  { id: 'supp-special', kind: 'supplementary', label: 'Supp. special', carrier: 'vest', supplements: 'special' },
  // Application slots — one per row, provided by their wearable carrier.
  { id: 'app1', kind: 'application', label: 'App 1', carrier: 'vest' },
  { id: 'app2', kind: 'application', label: 'App 2', carrier: 'vest' },
  { id: 'app3', kind: 'application', label: 'App 3', carrier: 'vest' },
  { id: 'app4', kind: 'application', label: 'App 4', carrier: 'coat' },
  { id: 'app5', kind: 'application', label: 'App 5', carrier: 'applique-vest' },
  { id: 'app6', kind: 'application', label: 'App 6', carrier: 'armbag' },
  { id: 'app7', kind: 'application', label: 'App 7', carrier: 'trousers' },
  { id: 'app8', kind: 'application', label: 'App 8', carrier: 'belt' },
];

/**
 * Fixed equipped carriers for this stage (Cosmetics toggles them later, issue
 * #29). The coat is off — its application slot shows as "not equipped".
 */
export const DEFAULT_CARRIERS: Record<CarrierId, boolean> = {
  vest: true,
  coat: false,
  'applique-vest': true,
  armbag: true,
  trousers: true,
  belt: true,
};

/** Rows of the Items pane grid: [hand, supplementary, application A, application B]. */
export const PANE_ROWS: ReadonlyArray<readonly [string, string, string, string]> = [
  ['primary', 'supp-primary', 'app1', 'app5'],
  ['secondary', 'supp-secondary', 'app2', 'app6'],
  ['special', 'supp-special', 'app3', 'app7'],
  ['alternative', '', 'app4', 'app8'],
];

export function slotDef(id: string): SlotDef | undefined {
  return SLOT_DEFS.find((s) => s.id === id);
}

export function carrierLabel(id: CarrierId): string {
  return CARRIER_LABELS[id];
}

/** Slots available with the given equipped carriers (default = this stage's set). */
export function activeSlots(carriers: Record<CarrierId, boolean> = DEFAULT_CARRIERS): SlotDef[] {
  return SLOT_DEFS.filter((s) => !s.carrier || carriers[s.carrier]);
}

export type PlacementResult = { ok: true } | { ok: false; reason: string };

/** Mod extension point: extra placement rules for body slots (issue #27). Return null to defer. */
export type SlotPlacementPolicy = (slot: SlotDef, def: ItemDef) => PlacementResult | null;

const placementPolicies: SlotPlacementPolicy[] = [];

export function registerSlotPlacementPolicy(policy: SlotPlacementPolicy): void {
  placementPolicies.push(policy);
}

/** Can `def` be placed into this slot? Hand slots use the item's allowed slots. */
export function canPlaceIn(slot: SlotDef, def: ItemDef): PlacementResult {
  if (slot.kind === 'hand') {
    return fitsSlot(def, slot.id as Slot)
      ? { ok: true }
      : { ok: false, reason: 'item does not fit this hand slot' };
  }
  // Reserved extension point; body-slot item classes are future work (#27).
  for (const policy of placementPolicies) {
    const result = policy(slot, def);
    if (result) return result;
  }
  return { ok: false, reason: 'slot class not implemented yet' };
}
