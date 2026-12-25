import { describe, expect, it } from 'vitest';
import { World } from './world.ts';
import { flatMap } from './map.ts';
import type { InputState } from './protocol.ts';
import { stateChecksum } from '../net/lockstep.ts';
import {
  canHold,
  DEFAULT_LOADOUT,
  emptySlots,
  itemDef,
  ITEM_DEFS,
  makeInstance,
  specialEligible,
  weightOf,
  type ItemDef,
} from './items.ts';

const map = flatMap(8, 8);

const NEUTRAL: InputState = {
  moveX: 0,
  moveZ: 0,
  yaw: 0,
  sprint: false,
  draw: false,
  cycle: false,
  use: false,
  special: false,
};

function step(w: World, patch: Partial<InputState> = {}, playerId = 0): void {
  w.step(new Map<number, InputState>([[playerId, { ...NEUTRAL, ...patch }]]));
}

function steps(w: World, n: number, patch: Partial<InputState> = {}, playerId = 0): void {
  for (let i = 0; i < n; i++) step(w, patch, playerId);
}

function held(w: World, playerId = 0) {
  const h = w.heldSnapshot().find((s) => s.playerId === playerId);
  if (!h) throw new Error(`no held summary for player ${playerId}`);
  return h;
}

/** World with the default loadout and no enemies/score pickups. */
function inventoryWorld(extra: { afterSpecial?: 'holster' | 'restore'; loadout?: Partial<Record<'primary' | 'secondary' | 'special', string>> } = {}): World {
  return new World({
    seed: 1,
    map,
    playerCount: 1,
    enemyCount: 0,
    itemCount: 0,
    loadout: extra.loadout ?? DEFAULT_LOADOUT,
    afterSpecial: extra.afterSpecial,
  });
}

/** Tap Q (one high tick, then low); returns after the draw completes. */
function drawPrimary(w: World): void {
  step(w, { draw: true });
  // drawTicks counted from the first high tick; remaining ticks are neutral.
  steps(w, (itemDef('rifle')!.drawTicks - 1));
  step(w);
}

/** Wound the player through serialize/deserialize (there is no damage system yet). */
function wound(w: World, hp: number): World {
  const state = w.serializeState();
  const player = state.entities.find((e) => e.id === 0);
  if (!player) throw new Error('missing player');
  player.hp = hp;
  return World.deserialize(state, map);
}

describe('item definitions + bag rules', () => {
  it('every defined item is well-formed and slot-typed', () => {
    for (const def of Object.values(ITEM_DEFS)) {
      expect(def.id in ITEM_DEFS).toBe(true);
      expect(def.drawTicks).toBeGreaterThan(0);
      expect(def.useTicks).toBeGreaterThan(0);
      expect(def.physics.mass).toBeGreaterThan(0);
      expect(def.physics.bulk).toBeGreaterThan(0);
    }
    expect(Object.keys(DEFAULT_LOADOUT).sort()).toEqual(['primary', 'secondary', 'special']);
  });

  it('canHold accepts an item that fits an empty compatible slot', () => {
    expect(canHold(emptySlots(), itemDef('rifle')!)).toEqual({ ok: true });
    const slots = emptySlots();
    slots.primary = makeInstance(itemDef('rifle')!);
    expect(canHold(slots, itemDef('pistol')!)).toEqual({ ok: true });
  });

  it('rejects too-big items before weight/slots', () => {
    const def = itemDef('rifle')!;
    expect(canHold(emptySlots(), def, { maxWeight: 0.01, maxBulk: def.physics.bulk - 0.01 })).toEqual({
      ok: false,
      reason: 'too-big',
    });
  });

  it('rejects items that would exceed the bag weight limit', () => {
    const def = itemDef('rifle')!;
    expect(canHold(emptySlots(), def, { maxWeight: def.physics.mass - 0.01, maxBulk: 99 })).toEqual({
      ok: false,
      reason: 'too-heavy',
    });
    // Weight is checked before slot occupancy.
    const slots = emptySlots();
    slots.primary = makeInstance(def);
    expect(weightOf(slots)).toBeCloseTo(def.physics.mass);
    expect(canHold(slots, def, { maxWeight: weightOf(slots), maxBulk: 99 })).toEqual({
      ok: false,
      reason: 'too-heavy',
    });
  });

  it('rejects a matching slot that is already occupied', () => {
    const slots = emptySlots();
    slots.primary = makeInstance(itemDef('rifle')!);
    slots.secondary = makeInstance(itemDef('pistol')!);
    slots.special = makeInstance(itemDef('bandage')!);
    expect(weightOf(slots)).toBeLessThanOrEqual(8);
    expect(canHold(slots, itemDef('rifle')!)).toEqual({ ok: false, reason: 'full' });
  });

  it('special eligibility follows the event condition', () => {
    const bandage = itemDef('bandage')!;
    expect(specialEligible(bandage, 100)).toBe(false);
    expect(specialEligible(bandage, 40)).toBe(false);
    expect(specialEligible(bandage, 39)).toBe(true);
    expect(specialEligible(undefined, 0)).toBe(false);
    const unconditional: ItemDef = { ...bandage, specialCondition: undefined };
    expect(specialEligible(unconditional, 100)).toBe(true);
  });
});

describe('inventory + held-item state machine', () => {
  it('starts holstered with the default loadout in non-stacked slots', () => {
    const w = inventoryWorld();
    const h = held(w);
    expect(h.slots).toEqual({ primary: 'ak47', secondary: 'pistol', special: 'bandage', alternative: null });
    expect(h.selected).toBe('primary');
    expect(h.drawn).toBe('none');
    expect(h.phase).toBe('holstered');
    expect(h.defId).toBeNull();
    expect(h.specialEligible).toBe(false); // hp 100 is above hpBelow 40
  });

  it('Q toggles draw → ready → holster on rising edges only', () => {
    const w = inventoryWorld();
    const drawTicks = itemDef('rifle')!.drawTicks;
    const holsterTicks = itemDef('rifle')!.holsterTicks;

    // Press Q: starts drawing.
    step(w, { draw: true });
    expect(held(w).drawn).toBe('primary');
    expect(held(w).phase).toBe('drawing');

    // Holding Q (level stays true) must not re-toggle once ready.
    steps(w, drawTicks - 1, { draw: true });
    expect(held(w).phase).toBe('ready');
    steps(w, 10, { draw: true });
    expect(held(w).phase).toBe('ready');
    expect(held(w).drawn).toBe('primary');

    // Release, then tap Q again → holster.
    step(w, { draw: false });
    step(w, { draw: true });
    expect(held(w).phase).toBe('holstering');
    steps(w, holsterTicks - 1);
    expect(held(w).phase).toBe('holstered');
    expect(held(w).drawn).toBe('none');
    expect(held(w).defId).toBeNull();
  });

  it('a Q tap shorter than the sim tick still toggles (rising edge seen once)', () => {
    const w = inventoryWorld();
    step(w, { draw: true }); // the input layer latches a sub-tick tap to one high tick
    step(w, { draw: false });
    expect(held(w).drawn).toBe('primary');
    expect(held(w).phase).toBe('drawing');
  });

  it('Tab cycles primary ↔ secondary, and a swap while drawn goes holster → draw', () => {
    const w = inventoryWorld();
    step(w, { cycle: true });
    step(w, { cycle: false });
    expect(held(w).selected).toBe('secondary');
    expect(held(w).drawn).toBe('none');

    // Back to primary, draw it, then cycle while ready.
    step(w, { cycle: true });
    step(w, { cycle: false });
    expect(held(w).selected).toBe('primary');
    drawPrimary(w);
    expect(held(w).phase).toBe('ready');
    expect(held(w).drawn).toBe('primary');

    step(w, { cycle: true });
    expect(held(w).selected).toBe('secondary');
    expect(held(w).phase).toBe('holstering');
    // Finish holstering the rifle, then drawing the pistol.
    const total = itemDef('rifle')!.holsterTicks + itemDef('pistol')!.drawTicks;
    steps(w, total);
    expect(held(w).phase).toBe('ready');
    expect(held(w).drawn).toBe('secondary');
    expect(held(w).defId).toBe('pistol');
  });

  it('cycle skips an empty slot and never selects the special', () => {
    const w = inventoryWorld({ loadout: { primary: 'rifle', special: 'bandage' } });
    step(w, { cycle: true });
    step(w, { cycle: false });
    expect(held(w).selected).toBe('primary'); // secondary is empty
    for (let i = 0; i < 10; i++) {
      step(w, { cycle: true });
      step(w, { cycle: false });
      expect(held(w).selected).not.toBe('special');
    }
  });

  it('LMB use holds to complete, cancels on release, then recovers', () => {
    const w = inventoryWorld();
    drawPrimary(w);
    const def = itemDef('rifle')!;
    // Hold LMB.
    let ticks = 0;
    while (held(w).phase !== 'recovering' && ticks < 20) {
      step(w, { use: true });
      ticks++;
    }
    expect(ticks).toBe(def.useTicks);
    expect(held(w).phase).toBe('recovering');
    steps(w, def.recoverTicks);
    expect(held(w).phase).toBe('ready');

    // Release mid-use cancels back to ready without completing.
    step(w, { use: true });
    expect(held(w).phase).toBe('using');
    step(w, { use: false });
    expect(held(w).phase).toBe('ready');
  });

  it('Space does nothing while the special condition is unmet', () => {
    const w = inventoryWorld();
    step(w, { special: true });
    steps(w, 20);
    expect(held(w).phase).toBe('holstered');
    expect(held(w).drawn).toBe('none');
    expect(held(w).slots.special).toBe('bandage');
  });

  it('Space auto-draws + uses the special when wounded, heals, consumes it, and holsters', () => {
    let w = inventoryWorld();
    w = wound(w, 30);
    const bandage = itemDef('bandage')!;
    expect(held(w).specialEligible).toBe(true);

    step(w, { special: true });
    // Space's auto-use runs to completion even though Space is released next tick.
    step(w, { special: false });
    expect(held(w).drawn).toBe('special');

    // drawing (remaining) + using + recovering
    const total = bandage.drawTicks + bandage.useTicks + bandage.recoverTicks + 2;
    for (let i = 0; i < total; i++) {
      step(w);
      if (held(w).phase === 'holstered') break;
    }
    expect(held(w).phase).toBe('holstered');
    expect(held(w).drawn).toBe('none');
    expect(held(w).slots.special).toBeNull(); // one use consumed the bandage
    const player = w.snapshot().find((e) => e.id === 0)!;
    expect(player.hp).toBe(55); // 30 + 25 heal, capped at 100
    expect(held(w).specialEligible).toBe(false); // no bandage left
  });

  it('after special: default holsters, restore re-draws the previous item', () => {
    const bandage = itemDef('bandage')!;
    const rifle = itemDef('rifle')!;

    // Default: holster.
    let holsterWorld = wound(inventoryWorld(), 30);
    drawPrimary(holsterWorld);
    step(holsterWorld, { special: true });
    step(holsterWorld, { special: false });
    const cycleTicks = bandage.drawTicks + bandage.useTicks + bandage.recoverTicks + 4;
    steps(holsterWorld, cycleTicks);
    expect(held(holsterWorld).phase).toBe('holstered');
    expect(held(holsterWorld).drawn).toBe('none');

    // Restore: previous drawn item comes back (through drawing).
    let restoreWorld = wound(inventoryWorld({ afterSpecial: 'restore' }), 30);
    drawPrimary(restoreWorld);
    expect(held(restoreWorld).phase).toBe('ready');
    step(restoreWorld, { special: true });
    step(restoreWorld, { special: false });
    // Finish special use + recovery; restore starts drawing the rifle.
    steps(restoreWorld, bandage.drawTicks + bandage.useTicks + bandage.recoverTicks + 3);
    expect(held(restoreWorld).drawn).toBe('primary');
    expect(held(restoreWorld).selected).toBe('primary');
    expect(['drawing', 'ready']).toContain(held(restoreWorld).phase);
    steps(restoreWorld, rifle.drawTicks + 2);
    expect(held(restoreWorld).phase).toBe('ready');
    expect(held(restoreWorld).defId).toBe('ak47'); // the default primary loadout
  });

  it('the after-special preference can be set per tick through InputState', () => {
    let w = wound(inventoryWorld(), 30);
    drawPrimary(w);
    step(w, { special: true, afterSpecial: 'restore' });
    step(w, { special: false, afterSpecial: 'restore' });
    const bandage = itemDef('bandage')!;
    steps(w, bandage.drawTicks + bandage.useTicks + bandage.recoverTicks + 4, { afterSpecial: 'restore' });
    expect(held(w).drawn).toBe('primary');
    expect(held(w).phase).not.toBe('holstered');
  });

  it('keeps inventories isolated per player', () => {
    const w = new World({
      seed: 3,
      map,
      playerCount: 2,
      enemyCount: 0,
      itemCount: 0,
      loadout: DEFAULT_LOADOUT,
    });
    step(w, { draw: true }, 1);
    step(w, {}, 1);
    expect(held(w, 0).phase).toBe('holstered');
    expect(held(w, 1).phase).toBe('drawing');
  });

  it('never picks up ground items into the inventory (pickups are a future issue)', () => {
    const w = new World({ seed: 1, map, playerCount: 1, enemyCount: 0, itemCount: 0 });
    const before = held(w).slots;
    w.spawnItem(0, 0); // player 0 starts at x=0, z=0
    step(w);
    expect(w.scoreValue).toBe(1);
    expect(held(w).slots).toEqual(before);
  });

  it('serializes mid-draw state and resumes identically', () => {
    const a = inventoryWorld();
    drawPrimary(a);
    step(a, { draw: true }); // begin holstering
    step(a, { draw: false });
    const b = World.deserialize(a.serializeState(), map);
    expect(held(b)).toEqual(held(a));
    for (let i = 0; i < 30; i++) {
      step(a, { cycle: true });
      step(b, { cycle: true });
      step(a);
      step(b);
    }
    expect(held(b)).toEqual(held(a));
    expect(b.snapshot()).toEqual(a.snapshot());
  });

  it('changes the lockstep checksum when inventory/held state changes', () => {
    const a = inventoryWorld();
    const b = inventoryWorld();
    expect(stateChecksum(a)).toBe(stateChecksum(b));
    step(a, { draw: true });
    expect(stateChecksum(a)).not.toBe(stateChecksum(b));
  });

  it('moves and swaps items between hand slots (AK-47 fits primary + secondary)', () => {
    const w = inventoryWorld();
    const move = (from: 'primary' | 'secondary' | 'special' | 'alternative', to: typeof from) =>
      w.moveInventoryItem(0, from, to);

    // AK-47 (primary) → secondary (pistol): a swap, since the pistol also fits primary.
    expect(move('primary', 'secondary')).toEqual({ ok: true });
    expect(held(w).slots).toEqual({ primary: 'pistol', secondary: 'ak47', special: 'bandage', alternative: null });

    // Bandage is special-only → swap with primary is rejected.
    expect(move('special', 'primary')).toEqual({ ok: false, reason: expect.stringContaining('not allowed') });
    // AK-47 is primary/secondary only → the alternative slot rejects it.
    expect(move('secondary', 'alternative')).toEqual({ ok: false, reason: expect.stringContaining('not allowed') });
    // Moving from an empty slot fails.
    expect(move('alternative', 'primary')).toEqual({ ok: false, reason: 'empty slot' });
    // Moving onto itself is a no-op.
    expect(move('primary', 'primary')).toEqual({ ok: true });
  });

  it('a move touching the drawn slot re-holsters', () => {
    const w = inventoryWorld();
    drawPrimary(w);
    expect(held(w).drawn).toBe('primary');
    expect(w.moveInventoryItem(0, 'primary', 'secondary')).toEqual({ ok: true });
    expect(held(w).drawn).toBe('none');
    expect(held(w).phase).toBe('holstered');
  });

  it('exposes instance stats (ammo 14/14, barrel new) in the held summary', () => {
    const w = inventoryWorld();
    const ak47 = held(w).instances.find((i) => i.slot === 'primary');
    expect(ak47).toEqual({ slot: 'primary', defId: 'ak47', stats: { ammo: 14, ammoMax: 14, barrel: 'new' } });
  });

  it('round-trips the alternative slot and instance stats through WorldState', () => {
    const a = inventoryWorld();
    a.moveInventoryItem(0, 'primary', 'secondary');
    const b = World.deserialize(a.serializeState(), map);
    expect(held(b).slots).toEqual(held(a).slots);
    expect(held(b).instances).toEqual(held(a).instances);
    for (let i = 0; i < 10; i++) {
      step(a);
      step(b);
    }
    expect(held(b)).toEqual(held(a));
  });
});
