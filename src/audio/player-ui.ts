/**
 * Music player HUD widget — a compact, collapsible floating bar (built into
 * the `#music-player` div in `index.html`). Renders the playlist, transport
 * controls, a seek bar, shuffle/repeat toggles and a music-only volume slider,
 * responds to the keyboard's Fn/media keys (previous / play-pause / next /
 * stop / volume), and mirrors metadata + playback state to the OS via the
 * MediaSession API (local-only, no telemetry). All state is session-only.
 */

import { audio, MUSIC_VOLUME_STEP } from './audio.ts';
import { mediaActionFor, mediaActionRepeats, type MediaAction } from './media-keys.ts';

export interface MusicPlayerUI {
  /** Cheap per-frame refresh of title, time and seek position. */
  update(): void;
  /** Rebuild the track list and toggle states after the playlist changes. */
  render(): void;
}

function btn(label: string, title: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.title = title;
  return b;
}

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec % 60);
  const m = Math.floor(sec / 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function initMusicPlayer(opts: { onAdd(): void }): MusicPlayerUI {
  const root = document.querySelector<HTMLDivElement>('#music-player');
  if (!root) throw new Error('missing #music-player');
  root.textContent = '';

  // --- pill (always visible) ---
  const pill = document.createElement('div');
  pill.id = 'music-pill';
  const prevBtn = btn('⏮', 'Previous track');
  const playBtn = btn('▶', 'Play / pause');
  const nextBtn = btn('⏭', 'Next track');
  const titleEl = document.createElement('span');
  titleEl.id = 'music-title';
  const timeEl = document.createElement('span');
  timeEl.id = 'music-time';
  const expandBtn = btn('▸', 'Expand player');
  pill.append(prevBtn, playBtn, nextBtn, titleEl, timeEl, expandBtn);

  // --- panel (expandable) ---
  const panel = document.createElement('div');
  panel.id = 'music-panel';
  panel.hidden = true;
  const seekEl = document.createElement('input');
  seekEl.type = 'range';
  seekEl.min = '0';
  seekEl.max = '1000';
  seekEl.value = '0';
  seekEl.title = 'Seek';
  const controls = document.createElement('div');
  controls.id = 'music-controls';
  const shuffleBtn = btn('🔀', 'Shuffle');
  const repeatBtn = btn('🔁', 'Repeat');
  const volumeEl = document.createElement('input');
  volumeEl.type = 'range';
  volumeEl.min = '0';
  volumeEl.max = '100';
  volumeEl.value = '50';
  volumeEl.title = 'Music volume';
  const addBtn = btn('Add…', 'Add music file (MP3/WAV/OGG)');
  controls.append(shuffleBtn, repeatBtn, volumeEl, addBtn);
  const listEl = document.createElement('ul');
  listEl.id = 'music-list';
  panel.append(seekEl, controls, listEl);

  root.append(pill, panel);

  let seeking = false;

  prevBtn.addEventListener('click', () => {
    audio.prevTrack();
    render();
  });
  playBtn.addEventListener('click', () => {
    audio.togglePlay();
    render();
  });
  nextBtn.addEventListener('click', () => {
    audio.nextTrack();
    render();
  });
  expandBtn.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    expandBtn.textContent = panel.hidden ? '▸' : '▾';
  });
  seekEl.addEventListener('pointerdown', () => (seeking = true));
  seekEl.addEventListener('pointerup', () => {
    seeking = false;
    seekEl.blur(); // release keyboard focus so WASD/B keep working
  });
  seekEl.addEventListener('input', () => {
    audio.seekFraction(Number(seekEl.value) / 1000);
  });
  shuffleBtn.addEventListener('click', () => {
    audio.toggleShuffle();
    render();
  });
  repeatBtn.addEventListener('click', () => {
    audio.cycleRepeat();
    render();
  });
  volumeEl.addEventListener('input', () => {
    audio.setMusicVolume(Number(volumeEl.value) / 100);
  });
  volumeEl.addEventListener('change', () => volumeEl.blur());
  addBtn.addEventListener('click', () => opts.onAdd());
  listEl.addEventListener('click', (e) => {
    const li = (e.target as HTMLElement).closest<HTMLLIElement>('li[data-track]');
    if (!li?.dataset.track) return;
    audio.selectTrack(li.dataset.track);
    render();
  });

  // --- Drag-and-drop reorder: the playlist plays top-to-bottom ---
  let draggedId: string | null = null;
  listEl.addEventListener('dragstart', (e) => {
    const li = (e.target as HTMLElement).closest<HTMLLIElement>('li[data-track]');
    if (!li?.dataset.track) return;
    draggedId = li.dataset.track;
    li.classList.add('dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', li.dataset.track);
    }
  });
  listEl.addEventListener('dragover', (e) => {
    const li = (e.target as HTMLElement).closest<HTMLLIElement>('li[data-track]');
    if (!li || !draggedId || li.dataset.track === draggedId) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  });
  listEl.addEventListener('drop', (e) => {
    e.preventDefault();
    const li = (e.target as HTMLElement).closest<HTMLLIElement>('li[data-track]');
    if (!li?.dataset.track || !draggedId || li.dataset.track === draggedId) return;
    const ids = audio.trackList().map((t) => t.id);
    const from = ids.indexOf(draggedId);
    const to = ids.indexOf(li.dataset.track);
    if (from < 0 || to < 0) return;
    audio.moveTrack(from, to);
    render();
  });
  listEl.addEventListener('dragend', () => {
    draggedId = null;
    listEl.querySelectorAll('.dragging').forEach((el) => el.classList.remove('dragging'));
  });

  // --- Media keys (Fn+media on most PC keyboards) ---
  // Detected via keydown: desktop browsers route hardware media keys to the
  // focused page as key events with the `Media*` / `AudioVolume*` codes. Volume
  // keys repeat while held; the transport keys fire once.
  const applyMediaAction = (action: MediaAction): void => {
    switch (action) {
      case 'previous': audio.prevTrack(); break;
      case 'playPause': audio.togglePlay(); break;
      case 'play': if (!audio.isPlaying) audio.play(); break;
      case 'pause': audio.pause(); break;
      case 'next': audio.nextTrack(); break;
      case 'stop': audio.stop(); break;
      case 'mute': audio.setMuted(!audio.isMuted); break;
      case 'volumeDown': audio.adjustMusicVolume(-MUSIC_VOLUME_STEP); break;
      case 'volumeUp': audio.adjustMusicVolume(MUSIC_VOLUME_STEP); break;
    }
    render();
  };

  window.addEventListener('keydown', (e) => {
    const action = mediaActionFor(e.code);
    if (!action) return;
    if (e.repeat && !mediaActionRepeats(action)) return;
    e.preventDefault(); // keep the browser's own media handling from double-firing
    applyMediaAction(action);
  });

  function render(): void {
    listEl.textContent = '';
    const current = audio.currentId;
    for (const track of audio.trackList()) {
      const li = document.createElement('li');
      li.dataset.track = track.id;
      li.draggable = true;
      li.textContent = `${track.kind === 'user' ? '♪ ' : ''}${track.title}`;
      li.classList.toggle('active', track.id === current);
      listEl.appendChild(li);
    }
    playBtn.textContent = audio.isPlaying ? '⏸' : '▶';
    shuffleBtn.classList.toggle('active', audio.isShuffle);
    repeatBtn.classList.toggle('active', audio.repeatMode !== 'off');
    repeatBtn.textContent = audio.repeatMode === 'off' ? '🔁' : `🔁 ${audio.repeatMode}`;
    volumeEl.value = String(Math.round(audio.musicVolumeLevel * 100));
  }

  function update(): void {
    titleEl.textContent = audio.currentTitle || 'No music';
    const pos = audio.position;
    const dur = audio.duration;
    timeEl.textContent = dur > 0 ? `${fmt(pos)} / ${fmt(dur)}` : '';
    if (!seeking) {
      seekEl.value = dur > 0 ? String(Math.round((pos / dur) * 1000)) : '0';
    }
    playBtn.textContent = audio.isPlaying ? '⏸' : '▶';

    // Mirror to the OS media session (metadata + playback state + position).
    if ('mediaSession' in navigator) {
      try {
        const ms = navigator.mediaSession;
        if (!ms.metadata || ms.metadata.title !== audio.currentTitle) {
          ms.metadata = new MediaMetadata({
            title: audio.currentTitle || 'NetInfantry',
            artist: 'NetInfantry',
            album: 'Game music',
          });
        }
        ms.playbackState = audio.isPlaying ? 'playing' : 'paused';
        if (dur > 0) {
          const m = ms as unknown as {
            setPositionState?: (s: { duration: number; playbackRate: number; position: number }) => void;
          };
          m.setPositionState?.({ duration: dur, playbackRate: 1, position: Math.min(pos, dur) });
        }
      } catch {
        // ignore — optional enhancement
      }
    }
  }

  render();
  return { update, render };
}
