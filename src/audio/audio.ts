/**
 * Web Audio manager (renderer-independent): a full music player plus one-shot
 * SFX. Decodes MP3/WAV/OGG, drives a session-only playlist (built-in + user
 * tracks), and unlocks on the first user gesture (autoplay policy).
 *
 * Music playback is implemented with the `offset` + `startedAt` pattern because
 * `AudioBufferSourceNode` cannot be paused: pausing stops the source and
 * remembers the elapsed offset; resuming restarts it at that offset. Track
 * advance/shuffle/repeat math lives in the pure `queue.ts` module.
 */

import { cycleRepeat, next, prev, setShuffle, type QueueState, type RepeatMode } from './queue.ts';
import type { BuiltinTrack } from './playlist.ts';
import { AUDIO_BASE_URL } from '../assets/manifest.ts';

/** Music-only volume step applied by the volume media keys (0–1). */
export const MUSIC_VOLUME_STEP = 0.1;

export interface MusicTrack {
  id: string;
  title: string;
  /** Built-in: file under baseUrl. User: decoded in memory only. */
  file?: string;
  /** Decoded buffer (user tracks decode once; built-in lazily and cached). */
  buffer?: AudioBuffer;
  kind: 'builtin' | 'user';
}

/** A read-only summary of a playlist entry for the UI. */
export interface TrackInfo {
  id: string;
  title: string;
  kind: 'builtin' | 'user';
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private volume = 1;
  private muted = false;
  /** name → file (relative to baseUrl), e.g. `{ pickup: 'pickup.wav' }`. */
  private files: Record<string, string> = {};

  // --- music player state ---
  private tracks: MusicTrack[] = [];
  private index = -1;
  private shuffle = false;
  private repeat: RepeatMode = 'off';
  private playing = false;
  private startedAt = 0; // ctx.currentTime when the current source started
  private offset = 0; // seconds into the current buffer
  private musicVolume = 0.5;

  constructor(private readonly baseUrl: string) {}

  /** Wire the audio file registry (from the asset manifest) — SFX resolution. */
  setFiles(files: Record<string, string>): void {
    this.files = files;
  }

  get isUnlocked(): boolean {
    return this.ctx !== null;
  }

  async unlock(): Promise<void> {
    if (!this.ctx) {
      const Ctor: typeof AudioContext =
        window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVolume;
      this.musicGain.connect(this.master);
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
  }

  // -------------------------------------------------------------------------
  // Music playlist
  // -------------------------------------------------------------------------

  /** Seed the playlist with the shipped tracks (idempotent). */
  initMusicPlaylist(builtins: readonly BuiltinTrack[]): void {
    if (this.tracks.length > 0) return;
    this.tracks = builtins.map((t) => ({ id: t.id, title: t.title, file: t.file, kind: 'builtin' as const }));
    this.index = this.tracks.length > 0 ? 0 : -1;
  }

  /** Decode every built-in track so titles/durations are available up front. */
  async preloadMusic(): Promise<void> {
    await Promise.all(this.tracks.filter((t) => t.kind === 'builtin').map((t) => this.decodeTrack(t)));
  }

  /** Decode a user-supplied audio file and append it to the playlist, then play it. */
  async addUserTrack(file: File): Promise<void> {
    await this.unlock();
    if (!this.ctx) throw new Error('audio: context unavailable');
    const bytes = await file.arrayBuffer();
    const buffer = await this.ctx.decodeAudioData(bytes);
    const track: MusicTrack = {
      id: `user:${Date.now()}:${file.name}`,
      title: file.name,
      buffer,
      kind: 'user',
    };
    this.tracks.push(track);
    this.index = this.tracks.length - 1;
    this.offset = 0;
    this.play();
  }

  private async decodeTrack(track: MusicTrack): Promise<AudioBuffer> {
    if (track.buffer) return track.buffer;
    if (!this.ctx || !track.file) throw new Error(`audio: no buffer for "${track.title}"`);
    const response = await fetch(`${this.baseUrl}/${track.file}`);
    if (!response.ok) throw new Error(`audio: ${track.file} not found (${response.status})`);
    const bytes = await response.arrayBuffer();
    track.buffer = await this.ctx.decodeAudioData(bytes);
    return track.buffer;
  }

  private currentTrack(): MusicTrack | undefined {
    return this.index >= 0 ? this.tracks[this.index] : undefined;
  }

  private queue(): QueueState {
    return {
      tracks: this.tracks.map((t) => t.id),
      index: this.index,
      shuffle: this.shuffle,
      repeat: this.repeat,
    };
  }

  private startSource(fromSeconds: number): void {
    if (!this.ctx || !this.musicGain) return;
    const track = this.currentTrack();
    if (!track?.buffer) return;
    const source = this.ctx.createBufferSource();
    source.buffer = track.buffer;
    source.loop = false; // advance/shuffle/repeat are handled in onEnded
    source.connect(this.musicGain);
    this.startedAt = this.ctx.currentTime;
    this.offset = fromSeconds;
    source.start(0, Math.max(0, fromSeconds));
    this.source = source;
    source.onended = () => this.onEnded(source);
  }

  private stopSource(): void {
    const src = this.source;
    this.source = null;
    if (src) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
  }

  private onEnded(source: AudioBufferSourceNode): void {
    if (this.source !== source) return; // manually stopped / replaced
    this.source = null;
    const result = next(this.queue());
    if (result.ended) {
      this.playing = false;
      this.offset = 0;
      this.startedAt = 0;
      return;
    }
    this.index = result.state.index;
    this.offset = 0;
    this.play();
  }

  /**
   * Start (or resume) the current track. Synchronous so a user pause can never
   * be clobbered by an in-flight async decode: built-in tracks are decoded by
   * `preloadMusic` and user tracks by `addUserTrack`, so the current buffer is
   * always ready by the time this runs.
   */
  play(): void {
    if (!this.ctx || !this.master) return;
    if (this.tracks.length === 0 || this.index < 0) return;
    if (!this.currentTrack()?.buffer) return; // not yet decoded
    this.stopSource();
    this.startSource(this.offset);
    this.playing = true;
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    if (this.ctx && this.source) {
      this.offset += this.ctx.currentTime - this.startedAt;
    }
    this.stopSource();
  }

  togglePlay(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  stopMusic(): void {
    this.pause();
  }

  /** Stop playback and reset the position to the start of the current track. */
  stop(): void {
    this.pause();
    this.offset = 0;
  }

  nextTrack(): void {
    const result = next(this.queue());
    if (result.ended) {
      this.playing = false;
      this.offset = 0;
      this.stopSource();
      return;
    }
    this.index = result.state.index;
    this.offset = 0;
    this.play();
  }

  prevTrack(): void {
    if (this.tracks.length === 0) return;
    this.index = prev(this.queue()).index;
    this.offset = 0;
    this.play();
  }

  selectTrack(id: string): void {
    const idx = this.tracks.findIndex((t) => t.id === id);
    if (idx < 0) return;
    this.index = idx;
    this.offset = 0;
    this.play();
  }

  seek(seconds: number): void {
    const dur = this.duration;
    if (!Number.isFinite(dur) || dur <= 0) return;
    const target = Math.min(dur, Math.max(0, seconds));
    if (this.playing) {
      this.stopSource();
      this.startSource(target);
    } else {
      this.offset = target;
    }
  }

  seekFraction(fraction: number): void {
    this.seek(fraction * this.duration);
  }

  toggleShuffle(): void {
    this.shuffle = setShuffle(this.queue(), !this.shuffle).shuffle;
  }

  cycleRepeat(): void {
    this.repeat = cycleRepeat(this.queue()).repeat;
  }

  // --- getters for the UI ---

  trackList(): TrackInfo[] {
    return this.tracks.map((t) => ({ id: t.id, title: t.title, kind: t.kind }));
  }

  get currentId(): string | null {
    return this.currentTrack()?.id ?? null;
  }

  get currentTitle(): string {
    return this.currentTrack()?.title ?? '';
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get isShuffle(): boolean {
    return this.shuffle;
  }

  get repeatMode(): RepeatMode {
    return this.repeat;
  }

  get hasTracks(): boolean {
    return this.tracks.length > 0;
  }

  /** Current playback position in seconds. */
  get position(): number {
    if (!this.source || !this.playing) return this.offset;
    return this.offset + (this.ctx ? this.ctx.currentTime - this.startedAt : 0);
  }

  /** Duration of the current track in seconds (0 until it's decoded). */
  get duration(): number {
    return this.currentTrack()?.buffer?.duration ?? 0;
  }

  get musicVolumeLevel(): number {
    return this.musicVolume;
  }

  setMusicVolume(volume: number): void {
    this.musicVolume = Math.min(1, Math.max(0, volume));
    if (this.musicGain) this.musicGain.gain.value = this.musicVolume;
  }

  /** Nudge the music-only volume by a relative amount (clamped 0–1). */
  adjustMusicVolume(delta: number): void {
    this.setMusicVolume(this.musicVolume + delta);
  }

  // -------------------------------------------------------------------------
  // SFX (on the master gain, so mute applies)
  // -------------------------------------------------------------------------

  private async load(name: string): Promise<void> {
    if (!this.ctx || this.buffers.has(name)) return;
    const file = this.files[name] ?? `${name}.wav`;
    const response = await fetch(`${this.baseUrl}/${file}`);
    if (!response.ok) throw new Error(`audio: ${file} not found (${response.status})`);
    const bytes = await response.arrayBuffer();
    this.buffers.set(name, await this.ctx.decodeAudioData(bytes));
  }

  async loadSfx(name: string): Promise<void> {
    await this.load(name);
  }

  async playSfx(name: string): Promise<void> {
    if (!this.ctx || !this.master) return;
    await this.load(name);
    const buffer = this.buffers.get(name);
    if (!buffer) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.master);
    source.start();
  }

  // -------------------------------------------------------------------------
  // Master volume / mute
  // -------------------------------------------------------------------------

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.master && !this.muted) this.master.gain.value = volume;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : this.volume;
  }

  get isMuted(): boolean {
    return this.muted;
  }
}

export const audio = new AudioManager(AUDIO_BASE_URL);
