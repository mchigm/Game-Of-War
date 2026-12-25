import { describe, expect, it } from 'vitest';
import {
  addTrack,
  createQueue,
  cycleRepeat,
  moveTrack,
  next,
  prev,
  removeTrack,
  selectTrack,
  setRepeat,
  setShuffle,
  type QueueState,
} from './queue.ts';

const q = (tracks: string[], index = 0): QueueState => createQueue(tracks, index);
const ids = (s: QueueState): string[] => [...s.tracks];

describe('queue', () => {
  it('starts at index 0 (or -1 when empty)', () => {
    expect(q(['a', 'b', 'c']).index).toBe(0);
    expect(q([]).index).toBe(-1);
  });

  it('adds tracks without duplicates and keeps the current index', () => {
    let s = q(['a']);
    s = addTrack(s, 'b');
    expect(ids(s)).toEqual(['a', 'b']);
    expect(addTrack(s, 'b')).toBe(s);
    expect(addTrack(q([]), 'x').index).toBe(0);
  });

  it('removes tracks and re-anchors the current index', () => {
    let s = q(['a', 'b', 'c'], 2);
    s = removeTrack(s, 'a'); // removing before current shifts index down
    expect(ids(s)).toEqual(['b', 'c']);
    expect(s.index).toBe(1);
    s = removeTrack(s, 'c'); // removing the current clamps to the tail
    expect(ids(s)).toEqual(['b']);
    expect(s.index).toBe(0);
    expect(removeTrack(s, 'b').index).toBe(-1);
    expect(removeTrack(q(['a', 'b'], 1), 'x').index).toBe(1); // unknown id: no-op
  });

  it('selects a track by id', () => {
    expect(selectTrack(q(['a', 'b', 'c'], 0), 'c').index).toBe(2);
    expect(selectTrack(q(['a', 'b']), 'z').index).toBe(0);
  });

  describe('next', () => {
    it('advances linearly and wraps with repeat:all', () => {
      const base = q(['a', 'b', 'c'], 0);
      expect(next(base).state.index).toBe(1);
      const atEnd = { ...base, index: 2 };
      expect(next(atEnd).ended).toBe(true);
      expect(next({ ...atEnd, repeat: 'all' }).state.index).toBe(0);
    });

    it('ends on the last track with repeat:off', () => {
      const atEnd = { ...q(['a', 'b'], 1), repeat: 'off' as const };
      expect(next(atEnd).ended).toBe(true);
    });

    it('stays put with repeat:one', () => {
      const one = { ...q(['a', 'b'], 1), repeat: 'one' as const };
      const r = next(one);
      expect(r.ended).toBe(false);
      expect(r.state.index).toBe(1);
    });

    it('shuffles to a different index (deterministic rand)', () => {
      const base = { ...q(['a', 'b', 'c'], 1), shuffle: true };
      // rand 0 → index 0 (≠ 1)
      expect(next(base, () => 0).state.index).toBe(0);
      // rand 0.999 → floor(2.997) = 2
      expect(next(base, () => 0.999).state.index).toBe(2);
      // single track: stays put
      const single = { ...q(['a'], 0), shuffle: true };
      expect(next(single, () => 0).state.index).toBe(0);
    });

    it('stops immediately on an empty queue', () => {
      expect(next(q([])).ended).toBe(true);
    });
  });

  describe('prev', () => {
    it('wraps to the last track at the start', () => {
      expect(prev(q(['a', 'b', 'c'], 0)).index).toBe(2);
      expect(prev(q(['a', 'b', 'c'], 1)).index).toBe(0);
    });

    it('stays put with repeat:one', () => {
      expect(prev({ ...q(['a', 'b'], 1), repeat: 'one' }).index).toBe(1);
    });

    it('shuffles to a different index', () => {
      expect(prev({ ...q(['a', 'b', 'c'], 1), shuffle: true }, () => 0).index).toBe(0);
    });

    it('no-ops on an empty queue', () => {
      expect(prev(q([])).index).toBe(-1);
    });
  });

  it('toggles shuffle and repeat', () => {
    const s = q(['a', 'b']);
    expect(setShuffle(s, true).shuffle).toBe(true);
    expect(setRepeat(s, 'all').repeat).toBe('all');
    expect(cycleRepeat(s).repeat).toBe('all'); // off → all
    expect(cycleRepeat(cycleRepeat(s)).repeat).toBe('one'); // all → one
    expect(cycleRepeat(cycleRepeat(cycleRepeat(s))).repeat).toBe('off'); // one → off
  });

  describe('moveTrack', () => {
    it('reorders the list', () => {
      const r = moveTrack(q(['a', 'b', 'c'], 0), 2, 0); // move c to the front
      expect(ids(r)).toEqual(['c', 'a', 'b']);
      const s = moveTrack(q(['a', 'b', 'c'], 0), 0, 2); // move a to the end
      expect(ids(s)).toEqual(['b', 'c', 'a']);
    });

    it('keeps the current track selected across a reorder', () => {
      const s = moveTrack(q(['a', 'b', 'c'], 1), 0, 2); // move a after c; b stays selected
      expect(ids(s)).toEqual(['b', 'c', 'a']);
      expect(s.index).toBe(0); // b moved to index 0 and stays selected
    });

    it('no-ops on out-of-range or identical indices', () => {
      expect(moveTrack(q(['a', 'b']), 0, 0)).toEqual(q(['a', 'b']));
      expect(ids(moveTrack(q(['a', 'b']), -1, 0))).toEqual(['a', 'b']);
      expect(ids(moveTrack(q(['a', 'b']), 0, 5))).toEqual(['a', 'b']);
    });
  });
});
