/**
 * Item definitions + pure inventory rules (Phase 1: inventories only).
 *
 * Every item is data: one `ItemDef` is the single source of truth for the sim
 * (draw/holster/use timing, physics mass/bulk/collider, behaviour), the
 * renderer (model + hand anchor) and the HUD. Players carry three slots —
 * primary, secondary and an event-conditional special — with one item per
 * slot (no stacking). Ground pickups, backpack access, item feel and the
 * Actions-menu override are tracked as future issues; `canHold` already models
 * the three pickup rejections so the pickup UI can be added without changing
 * this module.
 *
 * Pure module: no DOM, no timers, safe to import from the sim worker and tests.
 */

export type Slot = 'primary' | 'secondary' | 'special';
/** Slots reachable with Tab (the special is triggered with Space only). */
export type SelectableSlot = 'primary' | 'secondary';
export type DrawnSlot = Slot | 'none';
export type HeldPhase = 'holstered' | 'drawing' | 'ready' | 'using' | 'recovering' | 'holstering';
/** What happens after the special finishes: stay holstered (default) or re-draw the previous item. */
export type AfterSpecial = 'holster' | 'restore';
/** Why an item cannot be taken into the inventory. */
export type PickupRejection = 'too-big' | 'too-heavy' | 'full';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Event condition that makes the special slot eligible (e.g. bandages when hurt). */
export type SpecialCondition = { kind: 'hpBelow'; value: number };

export interface ItemDef {
  id: string;
  name: string;
  slot: Slot;
  /** Held model id (resolved by the renderer; falls back to the `item` model). */
  model: string;
  /** Hand anchor in player-local space (Y-up, +Z forward). */
  anchor: Vec3;
  physics: {
    /** kg — contributes to the bag weight limit. */
    mass: number;
    /** Slot bulk — must not exceed the bag's per-item bulk limit. */
    bulk: number;
    /** Held collider size (m) for future world physics / hitboxes. */
    collider: { w: number; h: number; d: number };
  };
  /** Ticks to draw the item from the inventory. */
  drawTicks: number;
  /** Ticks to stow the item. */
  holsterTicks: number;
  /** Ticks of continuous use before the effect fires. */
  useTicks: number;
  /** Ticks before the item can be used again. */
  recoverTicks: number;
  behaviour: 'hold' | 'bandage';
  /** Uses per instance; `bandage` consumes one per completed use. */
  defaultUses: number;
  heal?: number;
  /** When present, Space only works while this holds for the player. */
  specialCondition?: SpecialCondition;
}

export interface ItemInstance {
  defId: string;
  uses: number;
}

export interface InventorySlots {
  primary: ItemInstance | null;
  secondary: ItemInstance | null;
  special: ItemInstance | null;
}

export interface BagLimits {
  /** Total carried mass limit (kg). */
  maxWeight: number;
  /** Largest single item bulk the bag accepts. */
  maxBulk: number;
}

export const DEFAULT_BAG: BagLimits = { maxWeight: 8, maxBulk: 3 };

export const ITEM_DEFS: Readonly<Record<string, ItemDef>> = {
  rifle: {
    id: 'rifle',
    name: 'Rifle',
    slot: 'primary',
    model: 'item.rifle',
    anchor: { x: 0.32, y: 0.82, z: 0.38 },
    physics: { mass: 3.2, bulk: 3, collider: { w: 0.12, h: 0.14, d: 0.9 } },
    drawTicks: 8,
    holsterTicks: 6,
    useTicks: 3,
    recoverTicks: 2,
    behaviour: 'hold',
    defaultUses: 1,
  },
  pistol: {
    id: 'pistol',
    name: 'Pistol',
    slot: 'secondary',
    model: 'item.pistol',
    anchor: { x: 0.3, y: 0.84, z: 0.32 },
    physics: { mass: 1.1, bulk: 1, collider: { w: 0.08, h: 0.12, d: 0.24 } },
    drawTicks: 5,
    holsterTicks: 4,
    useTicks: 2,
    recoverTicks: 1,
    behaviour: 'hold',
    defaultUses: 1,
  },
  bandage: {
    id: 'bandage',
    name: 'Bandage',
    slot: 'special',
    model: 'item.bandage',
    anchor: { x: 0.28, y: 0.86, z: 0.3 },
    physics: { mass: 0.1, bulk: 1, collider: { w: 0.08, h: 0.04, d: 0.12 } },
    drawTicks: 4,
    holsterTicks: 2,
    useTicks: 30,
    recoverTicks: 6,
    behaviour: 'bandage',
    defaultUses: 1,
    heal: 25,
    specialCondition: { kind: 'hpBelow', value: 40 },
  },
};

/** Default starting loadout for every player (main passes it to the worker). */
export const DEFAULT_LOADOUT: Readonly<Partial<Record<Slot, string>>> = {
  primary: 'rifle',
  secondary: 'pistol',
  special: 'bandage',
};

export function itemDef(id: string): ItemDef | undefined {
  return ITEM_DEFS[id];
}

export function emptySlots(): InventorySlots {
  return { primary: null, secondary: null, special: null };
}

export function makeInstance(def: ItemDef): ItemInstance {
  return { defId: def.id, uses: def.defaultUses };
}

/** Total mass (kg) carried in the given slots. */
export function weightOf(slots: InventorySlots): number {
  let total = 0;
  for (const slot of ['primary', 'secondary', 'special'] as const) {
    const inst = slots[slot];
    if (!inst) continue;
    const def = itemDef(inst.defId);
    if (def) total += def.physics.mass;
  }
  return total;
}

/**
 * Can `def` be taken into `slots`? Rejections, in priority order:
 *  1. `too-big`   — the item's bulk exceeds what the bag accepts,
 *  2. `too-heavy` — adding the item would exceed the bag weight limit,
 *  3. `full`      — the item's slot already holds an item.
 */
export function canHold(
  slots: InventorySlots,
  def: ItemDef,
  bag: BagLimits = DEFAULT_BAG,
): { ok: true } | { ok: false; reason: PickupRejection } {
  if (def.physics.bulk > bag.maxBulk) return { ok: false, reason: 'too-big' };
  if (weightOf(slots) + def.physics.mass > bag.maxWeight) return { ok: false, reason: 'too-heavy' };
  if (slots[def.slot] !== null) return { ok: false, reason: 'full' };
  return { ok: true };
}

/** Whether the special slot's event condition holds for a player at `hp`. */
export function specialEligible(def: ItemDef | undefined, hp: number): boolean {
  if (!def) return false;
  const cond = def.specialCondition;
  if (!cond) return true;
  switch (cond.kind) {
    case 'hpBelow':
      return hp < cond.value;
  }
}

/** Snapshot summary of a player's held state for renderer + HUD (not for saving). */
export interface HeldSummary {
  playerId: number;
  selected: SelectableSlot;
  drawn: DrawnSlot;
  /** Definition of the drawn item (null when nothing is drawn / consumed). */
  defId: string | null;
  phase: HeldPhase;
  phaseTicks: number;
  slots: { primary: string | null; secondary: string | null; special: string | null };
  specialEligible: boolean;
}
