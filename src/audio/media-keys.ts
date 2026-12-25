/**
 * Hardware media-key detection — the Fn+media keys found on most PC keyboards.
 * Maps a `KeyboardEvent.code` to a player action so the music player can be
 * driven from the dedicated keys (previous / play-pause / next / stop, and the
 * volume keys) instead of letter shortcuts. Pure mapping, unit-testable.
 */

export type MediaAction =
  | 'previous'
  | 'playPause'
  | 'play'
  | 'pause'
  | 'next'
  | 'stop'
  | 'mute'
  | 'volumeDown'
  | 'volumeUp';

const CODE_TO_ACTION: Record<string, MediaAction> = {
  MediaTrackPrevious: 'previous',
  MediaPlayPause: 'playPause',
  MediaPlay: 'play',
  MediaPause: 'pause',
  MediaTrackNext: 'next',
  MediaStop: 'stop',
  AudioVolumeMute: 'mute',
  AudioVolumeDown: 'volumeDown',
  AudioVolumeUp: 'volumeUp',
};

/** Resolve a media action from a key code, or null if it's not a media key. */
export function mediaActionFor(code: string): MediaAction | null {
  return CODE_TO_ACTION[code] ?? null;
}

/** Whether holding the key should repeat the action (only volume steps repeat). */
export function mediaActionRepeats(action: MediaAction): boolean {
  return action === 'volumeDown' || action === 'volumeUp';
}
