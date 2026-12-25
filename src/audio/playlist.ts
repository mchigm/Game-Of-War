/**
 * Built-in music playlist — the shipped, CC0/original tracks the player starts
 * with. Files live in `assets-src/audio/` and resolve relative to the audio
 * base URL; both tracks are already in the drop-in folder (no `pnpm assets`
 * needed). User-dropped files (session-only) are appended at runtime by the
 * `AudioManager` and never appear here.
 */

import { RESOLVED_ASSETS } from '../assets/manifest.ts';

export interface BuiltinTrack {
  /** Stable id used as the queue key. */
  id: string;
  /** Human-readable title shown in the player. */
  title: string;
  /** File under AUDIO_BASE_URL. */
  file: string;
}

export const BUILTIN_TRACKS: readonly BuiltinTrack[] = [
  { id: 'adventure', title: 'Adventure Theme', file: RESOLVED_ASSETS.music },
  { id: 'legacy', title: 'Legacy Chiptune', file: 'legacy_music.wav' },
];
