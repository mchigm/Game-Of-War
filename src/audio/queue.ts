/**
 * Pure playlist/queue state machine for the music player. No DOM, no Web Audio,
 * no timers — just the index/track math, so it's testable in Vitest's `node`
 * environment and independent of the render/audio layers.
 *
 * `tracks` holds stable track ids (the `AudioManager` maps an id back to its
 * decoded buffer + title). The `rand` parameter lets tests control shuffle.
 */

export type RepeatMode = 'off' | 'one' | 'all';

export interface QueueState {
  readonly tracks: readonly string[];
  /** Index of the current track, or -1 when the queue is empty. */
  readonly index: number;
  readonly shuffle: boolean;
  readonly repeat: RepeatMode;
}

export interface StepResult {
  state: QueueState;
  /** True when the queue is exhausted and playback should stop. */
  ended: boolean;
}

export function createQueue(tracks: readonly string[] = [], index = 0): QueueState {
  return {
    tracks,
    index: tracks.length > 0 ? Math.min(Math.max(0, index), tracks.length - 1) : -1,
    shuffle: false,
    repeat: 'off',
  };
}

export function addTrack(s: QueueState, id: string): QueueState {
  if (s.tracks.includes(id)) return s;
  return { ...s, tracks: [...s.tracks, id], index: s.index < 0 ? 0 : s.index };
}

export function removeTrack(s: QueueState, id: string): QueueState {
  const idx = s.tracks.indexOf(id);
  if (idx < 0) return s;
  const tracks = s.tracks.filter((t) => t !== id);
  let index = s.index;
  if (tracks.length === 0) index = -1;
  else if (idx < s.index) index = s.index - 1;
  else if (idx === s.index) index = Math.min(s.index, tracks.length - 1);
  return { ...s, tracks, index };
}

export function selectTrack(s: QueueState, id: string): QueueState {
  const idx = s.tracks.indexOf(id);
  if (idx < 0) return s;
  return { ...s, index: idx };
}

/**
 * Move the track at `from` so it ends up at index `to` (drag-and-drop reorder).
 * The current track stays selected: its index is re-anchored to the same id.
 * No-op (same state) when the indices are out of range or `from === to`.
 */
export function moveTrack(s: QueueState, from: number, to: number): QueueState {
  if (from === to || from < 0 || to < 0 || from >= s.tracks.length || to >= s.tracks.length) return s;
  const tracks = [...s.tracks];
  const currentId = s.index >= 0 && s.index < tracks.length ? tracks[s.index] : undefined;
  const [moved] = tracks.splice(from, 1);
  tracks.splice(to, 0, moved!);
  const index = currentId !== undefined ? tracks.indexOf(currentId) : s.index;
  return { ...s, tracks, index };
}

/** Random index that differs from `current`, or `current` for a single-track queue. */
function shuffledIndex(s: QueueState, rand: () => number): number {
  if (s.tracks.length <= 1) return s.index;
  let i = s.index;
  while (i === s.index) i = Math.floor(rand() * s.tracks.length);
  return i;
}

export function next(s: QueueState, rand: () => number = Math.random): StepResult {
  if (s.tracks.length === 0) return { state: s, ended: true };
  if (s.repeat === 'one') return { state: { ...s }, ended: false };
  if (s.shuffle) {
    return { state: { ...s, index: shuffledIndex(s, rand) }, ended: false };
  }
  if (s.index + 1 < s.tracks.length) return { state: { ...s, index: s.index + 1 }, ended: false };
  if (s.repeat === 'all') return { state: { ...s, index: 0 }, ended: false };
  return { state: s, ended: true }; // end of list with repeat off
}

export function prev(s: QueueState, rand: () => number = Math.random): QueueState {
  if (s.tracks.length === 0) return s;
  if (s.repeat === 'one') return { ...s };
  if (s.shuffle) return { ...s, index: shuffledIndex(s, rand) };
  const index = s.index - 1 < 0 ? s.tracks.length - 1 : s.index - 1;
  return { ...s, index };
}

export function setShuffle(s: QueueState, on: boolean): QueueState {
  return { ...s, shuffle: on };
}

export function setRepeat(s: QueueState, mode: RepeatMode): QueueState {
  return { ...s, repeat: mode };
}

/** Cycle repeat off → all → one → off. */
export function cycleRepeat(s: QueueState): QueueState {
  const order: RepeatMode[] = ['off', 'all', 'one'];
  const nextMode = order[(order.indexOf(s.repeat) + 1) % order.length]!;
  return { ...s, repeat: nextMode };
}
