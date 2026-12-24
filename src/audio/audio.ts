/**
 * Minimal Web Audio manager (renderer-independent). Decodes OGG/MP3/WAV,
 * plays looped music and one-shot SFX. Audio must be unlocked from a user
 * gesture (autoplay policy) — call `unlock()` on the first pointer/key event.
 */

import { AUDIO_BASE_URL } from '../assets/manifest.ts';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicSource: AudioBufferSourceNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private volume = 1;
  private muted = false;
  /** name → file (relative to baseUrl), e.g. `{ music: 'music.ogg' }`. */
  private files: Record<string, string> = {};
  /** Name of the user-supplied track, if one is playing (never uploaded). */
  private customName = "";

  constructor(private readonly baseUrl = AUDIO_BASE_URL) {}

  /** Wire the audio file registry (from the asset manifest). */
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
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
  }

  private async load(name: string): Promise<void> {
    if (!this.ctx || this.buffers.has(name)) return;
    const file = this.files[name] ?? `${name}.wav`;
    const response = await fetch(`${this.baseUrl}/${file}`);
    if (!response.ok) throw new Error(`audio: ${file} not found (${response.status})`);
    const bytes = await response.arrayBuffer();
    this.buffers.set(name, await this.ctx.decodeAudioData(bytes));
  }

  async loadMusic(name: string): Promise<void> {
    await this.load(name);
  }

  async loadSfx(name: string): Promise<void> {
    await this.load(name);
  }

  async playMusic(name: string, loop = true): Promise<void> {
    if (!this.ctx || !this.master) return;
    await this.load(name);
    this.stopMusic();
    const buffer = this.buffers.get(name);
    if (!buffer) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.5;
    source.connect(gain).connect(this.master);
    source.start();
    this.musicSource = source;
  }

  stopMusic(): void {
    if (this.musicSource) {
      try {
        this.musicSource.stop();
      } catch {
        // already stopped
      }
      this.musicSource = null;
    }
  }

  /**
   * Decode and play a user-supplied audio file (MP3/WAV/OGG — MP3 is the
   * safest on Safari) as looped BGM. The file is decoded locally and never
   * leaves the device. Session-only: reloading restores the built-in track.
   */
  async playCustomMusic(file: File): Promise<void> {
    await this.unlock();
    if (!this.ctx || !this.master) throw new Error("audio: context unavailable");
    const bytes = await file.arrayBuffer();
    const buffer = await this.ctx.decodeAudioData(bytes);
    this.customName = file.name;
    this.stopMusic();
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.5;
    source.connect(gain).connect(this.master);
    source.start();
    this.musicSource = source;
  }

  /** Stop any custom track and return to a built-in manifest track. */
  async restoreMusic(name: string): Promise<void> {
    this.customName = "";
    await this.playMusic(name);
  }

  get customMusicName(): string {
    return this.customName;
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

export const audio = new AudioManager();
