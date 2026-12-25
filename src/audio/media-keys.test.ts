import { describe, expect, it } from 'vitest';
import { mediaActionFor, mediaActionRepeats } from './media-keys.ts';

describe('media-keys', () => {
  it('maps media key codes to actions', () => {
    expect(mediaActionFor('MediaTrackPrevious')).toBe('previous');
    expect(mediaActionFor('MediaPlayPause')).toBe('playPause');
    expect(mediaActionFor('MediaPlay')).toBe('play');
    expect(mediaActionFor('MediaPause')).toBe('pause');
    expect(mediaActionFor('MediaTrackNext')).toBe('next');
    expect(mediaActionFor('MediaStop')).toBe('stop');
    expect(mediaActionFor('AudioVolumeMute')).toBe('mute');
    expect(mediaActionFor('AudioVolumeDown')).toBe('volumeDown');
    expect(mediaActionFor('AudioVolumeUp')).toBe('volumeUp');
  });

  it('returns null for non-media keys', () => {
    expect(mediaActionFor('KeyB')).toBeNull();
    expect(mediaActionFor('ArrowUp')).toBeNull();
    expect(mediaActionFor('')).toBeNull();
  });

  it('only volume steps repeat while held', () => {
    expect(mediaActionRepeats('volumeUp')).toBe(true);
    expect(mediaActionRepeats('volumeDown')).toBe(true);
    expect(mediaActionRepeats('playPause')).toBe(false);
    expect(mediaActionRepeats('next')).toBe(false);
    expect(mediaActionRepeats('mute')).toBe(false);
  });
});
