import { describe, expect, it } from 'vitest';
import { itemDef } from '../sim/items.ts';
import {
  DEFAULT_CARRIERS,
  PANE_ROWS,
  SLOT_DEFS,
  activeSlots,
  canPlaceIn,
  carrierLabel,
  registerSlotPlacementPolicy,
  slotDef,
} from './slots.ts';

describe('inventory slot registry', () => {
  it('defines the hand, supplementary and application slots with carriers', () => {
    expect(SLOT_DEFS.map((s) => s.id)).toEqual([
      'primary', 'secondary', 'special', 'alternative',
      'supp-primary', 'supp-secondary', 'supp-special',
      'app1', 'app2', 'app3', 'app4', 'app5', 'app6', 'app7', 'app8',
    ]);
    expect(slotDef('app1')?.carrier).toBe('vest');
    expect(carrierLabel('applique-vest')).toBe('Appliqué vest');
    expect(slotDef('primary')?.hand).toBe('right');
    expect(slotDef('alternative')?.hand).toBe('left');
    expect(slotDef('supp-primary')?.supplements).toBe('primary');
  });

  it('lays the pane out as 4 rows × 4 columns', () => {
    expect(PANE_ROWS).toEqual([
      ['primary', 'supp-primary', 'app1', 'app5'],
      ['secondary', 'supp-secondary', 'app2', 'app6'],
      ['special', 'supp-special', 'app3', 'app7'],
      ['alternative', '', 'app4', 'app8'],
    ]);
  });

  it('derives active slots from the equipped carriers (coat is off this stage)', () => {
    const ids = activeSlots().map((s) => s.id);
    expect(ids).toContain('app1');
    expect(ids).not.toContain('app4'); // coat not equipped
    const withCoat = activeSlots({ ...DEFAULT_CARRIERS, coat: true }).map((s) => s.id);
    expect(withCoat).toContain('app4');
  });

  it('places items by their allowed hand slots', () => {
    const ak47 = itemDef('ak47')!;
    const bandage = itemDef('bandage')!;
    expect(canPlaceIn(slotDef('primary')!, ak47)).toEqual({ ok: true });
    expect(canPlaceIn(slotDef('secondary')!, ak47)).toEqual({ ok: true });
    expect(canPlaceIn(slotDef('special')!, bandage)).toEqual({ ok: true });
    expect(canPlaceIn(slotDef('primary')!, bandage).ok).toBe(false);
    expect(canPlaceIn(slotDef('alternative')!, ak47).ok).toBe(false);
  });

  it('rejects body slots until item classes exist, with a mod extension point', () => {
    expect(canPlaceIn(slotDef('app1')!, itemDef('ak47')!).ok).toBe(false);
    registerSlotPlacementPolicy((slot, def) =>
      slot.id === 'app1' && def.id === 'ak47' ? { ok: true } : null,
    );
    expect(canPlaceIn(slotDef('app1')!, itemDef('ak47')!)).toEqual({ ok: true });
    expect(canPlaceIn(slotDef('app2')!, itemDef('ak47')!).ok).toBe(false);
  });
});
