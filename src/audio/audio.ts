/**
 * Minimal Web Audio manager (renderer-independent). Decodes OGG/MP3/WAV,
 * plays looped music and one-shot SFX. Audio must be unlocked from a user
 * gesture (autoplay policy) — call `unlock()` on the first pointer/key event.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicSource: AudioBufferSourceNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private volume = 1;
  private muted = false;

  constructor(private readonly baseUrl = '/assets/audio') {}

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
    const response = await fetch(`${this.baseUrl}/${name}.wav`);
    if (!response.ok) throw new Error(`audio: ${name}.wav not found (${response.status})`);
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
