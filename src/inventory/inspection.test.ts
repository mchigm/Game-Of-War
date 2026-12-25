import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HEAT_TIERS,
  inspectionsFor,
  inspectReveal,
  inspectTier,
  heatLevel,
  type InspectionDef,
} from './inspection.ts';

const heat: InspectionDef = { id: 'heat', label: 'heat', tone: 'heat', kind: 'heat', tierTimes: DEFAULT_HEAT_TIERS };

describe('inspection tiles', () => {
  it('the AK-47 exposes ammo + barrel, and no heat tile yet', () => {
    const ids = inspectionsFor('ak47').map((d) => d.id);
    expect(ids).toEqual(['ammo', 'barrel']);
    expect(ids).not.toContain('heat');
    expect(inspectionsFor('missing')).toEqual([]);
  });

  it('reveals ammo as count and barrel as its state word', () => {
    const [ammo, barrel] = inspectionsFor('ak47')!;
    expect(inspectReveal(ammo!, { ammo: 14, ammoMax: 14 }, 0)).toBe('14 / 14');
    expect(inspectReveal(ammo!, { ammo: 7, ammoMax: 14 }, 0)).toBe('7 / 14');
    expect(inspectReveal(barrel!, { barrel: 'new' }, 0)).toBe('new');
    expect(inspectReveal(barrel!, { barrel: 'broken' }, 0)).toBe('broken');
    expect(inspectReveal(barrel!, { barrel: 'unknown' }, 0)).toBe('new'); // falls back
    expect(inspectReveal(barrel!, {}, 0)).toBe('new');
  });

  it('heat tiles reveal progressively: hot → ~°C → accurate °C', () => {
    expect(inspectTier(heat, 0)).toBe('overview');
    expect(inspectTier(heat, 1999)).toBe('overview');
    expect(inspectTier(heat, 2000)).toBe('brief');
    expect(inspectTier(heat, 4999)).toBe('brief');
    expect(inspectTier(heat, 5000)).toBe('accurate');

    expect(inspectReveal(heat, { heat: 63.2 }, 0)).toBe('hot');
    expect(inspectReveal(heat, { heat: 63.2 }, 2500)).toBe('~63 °C');
    expect(inspectReveal(heat, { heat: 63.2 }, 6000)).toBe('63.2 °C');
    expect(inspectReveal(heat, {}, 6000)).toBe('no heat information');
  });

  it('count/state tiles are single-tier regardless of elapsed time', () => {
    const [ammo] = inspectionsFor('ak47')!;
    expect(inspectTier(ammo!, 99999)).toBe('overview');
    expect(inspectReveal(ammo!, { ammo: 3, ammoMax: 14 }, 99999)).toBe('3 / 14');
  });

  it('maps temperature to a glow level', () => {
    expect(heatLevel(undefined)).toBe('cool');
    expect(heatLevel(20)).toBe('cool');
    expect(heatLevel(55)).toBe('warm');
    expect(heatLevel(90)).toBe('hot');
  });
});
