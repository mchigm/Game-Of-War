/**
 * Item definitions + pure inventory rules.
 *
 * Every item is data: one `ItemDef` is the single source of truth for the sim
 * (draw/holster/use timing, physics mass/bulk/collider, behaviour), the
 * renderer (model + hand anchor), the inventory tile UI (art: 2-D shape +
 * icon, description, add-on slots, inspection stats) and the HUD. Players
 * carry four hand slots — primary, secondary, an event-conditional special and
 * an alternative (off-hand) — with one item per slot (no stacking).
 *
 * Extension points (modding / future development):
 *  - `registerItemDef` adds item definitions at runtime (call before the world
 *    is created; the sim worker keeps the same registry for gameplay effects).
 *  - `allowedSlots` lets an item fit several hand slots (e.g. the AK-47 fits
 *    primary and secondary); per-slot size limits (issue #24) and item
 *    dimensions (issue #25) plug into `canHold`/`canPlaceItem` later.
 *  - `addonSlots` is reserved for attachment slots (scope/magazine/muzzle);
 *    the AK-47 defines none yet.
 *  - `defaultStats` seeds per-instance inspection values (ammo, barrel state);
 *    live sim-driven stats are tracked in issue #26.
 *
 * Pure module: no DOM, no timers, safe to import from the sim worker and tests.
 */

export type Slot = 'primary' | 'secondary' | 'special' | 'alternative';
/** Slots reachable with Tab (the special is triggered with Space only). */
export type SelectableSlot = 'primary' | 'secondary';
export type DrawnSlot = Slot | 'none';
export type HeldPhase = 'holstered' | 'drawing' | 'ready' | 'using' | 'recovering' | 'holstering';
/** What happens after the special finishes: stay holstered (default) or re-draw the previous item. */
export type AfterSpecial = 'holster' | 'restore';
/** Why an item cannot be taken into the inventory. */
export type PickupRejection = 'too-big' | 'too-heavy' | 'full';

/** All inventory slots in display order (hand slots first, then the alternative). */
export const HAND_SLOTS: readonly Slot[] = ['primary', 'secondary', 'special', 'alternative'];

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Event condition that makes the special slot eligible (e.g. bandages when hurt). */
export type SpecialCondition = { kind: 'hpBelow'; value: number };

/** Per-instance stat values (JSON-safe scalars), e.g. `{ ammo: 14, ammoMax: 14, barrel: 'new' }`. */
export type ItemStats = Record<string, string | number>;

export interface ItemDef {
  id: string;
  name: string;
  /** Default slot (used by legacy callers); `allowedSlots` overrides for placement. */
  slot: Slot;
  /** Hand slots this item may occupy (default: only `slot`). */
  allowedSlots?: Slot[];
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
  /** Short description for the inventory tile info block. */
  description?: string;
  /** Mark the item as a testing-use placeholder (badge on the tile). */
  testing?: boolean;
  /** Reserved attachment slot ids (scope/magazine/muzzle…) — empty for now. */
  addonSlots?: string[];
  /** Initial per-instance inspection values (static until issue #26). */
  defaultStats?: ItemStats;
}

export interface ItemInstance {
  defId: string;
  uses: number;
  /** Per-instance stat values (JSON-safe; seeded from `ItemDef.defaultStats`). */
  stats: ItemStats;
  /** Reserved attachment slots: `{ slot, defId | null }[]` (empty until issue #27). */
  addons: Array<{ slot: string; defId: string | null }>;
}

export interface InventorySlots {
  primary: ItemInstance | null;
  secondary: ItemInstance | null;
  special: ItemInstance | null;
  alternative: ItemInstance | null;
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
    allowedSlots: ['primary', 'secondary'],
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
  ak47: {
    id: 'ak47',
    name: 'AK-47',
    slot: 'primary',
    allowedSlots: ['primary', 'secondary'],
    model: 'item.ak47',
    anchor: { x: 0.32, y: 0.82, z: 0.38 },
    physics: { mass: 4.3, bulk: 3, collider: { w: 0.14, h: 0.14, d: 0.95 } },
    drawTicks: 8,
    holsterTicks: 6,
    useTicks: 3,
    recoverTicks: 2,
    behaviour: 'hold',
    defaultUses: 1,
    description: 'AK-47 — placeholder rifle for inventory UI testing only.',
    testing: true,
    addonSlots: [],
    defaultStats: { ammo: 14, ammoMax: 14, barrel: 'new' },
  },
};

/** Default starting loadout for every player (main passes it to the worker). */
export const DEFAULT_LOADOUT: Readonly<Partial<Record<Slot, string>>> = {
  primary: 'ak47',
  secondary: 'pistol',
  special: 'bandage',
};

/** Runtime item registry — mods register extra defs before the world is created. */
const EXTRA_ITEM_DEFS = new Map<string, ItemDef>();

export function registerItemDef(def: ItemDef): void {
  EXTRA_ITEM_DEFS.set(def.id, def);
}

export function itemDef(id: string): ItemDef | undefined {
  return ITEM_DEFS[id] ?? EXTRA_ITEM_DEFS.get(id);
}

export function allItemDefs(): ItemDef[] {
  return [...Object.values(ITEM_DEFS), ...EXTRA_ITEM_DEFS.values()];
}

export function emptySlots(): InventorySlots {
  return { primary: null, secondary: null, special: null, alternative: null };
}

export function makeInstance(def: ItemDef): ItemInstance {
  return {
    defId: def.id,
    uses: def.defaultUses,
    stats: { ...(def.defaultStats ?? {}) },
    addons: (def.addonSlots ?? []).map((slot) => ({ slot, defId: null })),
  };
}

/** Hand slots an item may occupy (default: only its primary slot). */
export function allowedSlotsFor(def: ItemDef): Slot[] {
  return def.allowedSlots ?? [def.slot];
}

/** Whether `def` may be placed into `slot` (per-slot size limits arrive in issue #24). */
export function fitsSlot(def: ItemDef, slot: Slot): boolean {
  return allowedSlotsFor(def).includes(slot);
}

/** Total mass (kg) carried in the given slots. */
export function weightOf(slots: InventorySlots): number {
  let total = 0;
  for (const slot of HAND_SLOTS) {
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
 *  3. `full`      — every hand slot the item fits is already occupied.
 */
export function canHold(
  slots: InventorySlots,
  def: ItemDef,
  bag: BagLimits = DEFAULT_BAG,
): { ok: true } | { ok: false; reason: PickupRejection } {
  if (def.physics.bulk > bag.maxBulk) return { ok: false, reason: 'too-big' };
  if (weightOf(slots) + def.physics.mass > bag.maxWeight) return { ok: false, reason: 'too-heavy' };
  const free = allowedSlotsFor(def).some((slot) => slots[slot] === null);
  if (!free) return { ok: false, reason: 'full' };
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
  slots: { primary: string | null; secondary: string | null; special: string | null; alternative: string | null };
  /** Per-slot instance details for the inventory tiles (defId + stats). */
  instances: Array<{ slot: Slot; defId: string; stats: ItemStats }>;
  specialEligible: boolean;
}
