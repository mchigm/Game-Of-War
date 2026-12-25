import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ASSET_FILES,
  AUDIO_ASSETS,
  AUDIO_BASE_URL,
  MODEL_ASSETS,
  MODEL_BASE_URL,
  RESOLVED_ASSETS,
  itemArtFor,
} from './manifest.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));

describe('asset manifest (drop-in contract)', () => {
  it('generated catalog covers the assets-src/ folder', () => {
    for (const dir of ['audio', 'models', 'ui', 'maps'] as const) {
      expect(ASSET_FILES[dir].length, `assets-src/${dir} is empty — run \`pnpm assets\``).toBeGreaterThan(0);
      for (const file of ASSET_FILES[dir]) {
        const path = join(root, 'public', dir === 'maps' ? 'maps' : 'assets/' + dir, file);
        expect(existsSync(path), `assets-src/${dir}/${file} not synced to ${path} — run \`pnpm assets\``).toBe(true);
      }
    }
  });

  it('resolves a BGM and SFX from the catalog', () => {
    expect(RESOLVED_ASSETS.music.length).toBeGreaterThan(0);
    expect(RESOLVED_ASSETS.pickup.length).toBeGreaterThan(0);
    expect(ASSET_FILES.audio).toContain(RESOLVED_ASSETS.music);
    expect(ASSET_FILES.audio).toContain(RESOLVED_ASSETS.pickup);
  });

  it('references model files that exist', () => {
    for (const [kind, asset] of Object.entries(MODEL_ASSETS)) {
      const path = join(root, 'public', MODEL_BASE_URL.replace(/^\//, ''), asset.file);
      expect(existsSync(path), `missing model for "${kind}" at ${path} — run \`pnpm assets\``).toBe(true);
    }
  });

  it('references audio files that exist', () => {
    for (const [name, asset] of Object.entries(AUDIO_ASSETS)) {
      const path = join(root, 'public', AUDIO_BASE_URL.replace(/^\//, ''), asset.file);
      expect(existsSync(path), `missing audio "${name}" at ${path} — run \`pnpm assets\``).toBe(true);
    }
  });

  it('resolves inventory item art from the drop-in catalog', () => {
    expect(itemArtFor('ak47').shape).toContain('ak47.shape.svg');
    expect(itemArtFor('ak47').icon).toContain('ak47.icon.svg');
    expect(itemArtFor('missing')).toEqual({ shape: null, icon: null });
  });

  it('has unique file names and non-empty entries', () => {
    const models = Object.values(MODEL_ASSETS).map((a) => a.file);
    const audio = Object.values(AUDIO_ASSETS).map((a) => a.file);
    expect(new Set(models).size).toBe(models.length);
    expect(new Set(audio).size).toBe(audio.length);
    for (const f of [...models, ...audio]) expect(f.length).toBeGreaterThan(0);
  });

  it('service worker precaches every manifest asset', () => {
    const sw = readFileSync(join(root, 'public', 'sw.js'), 'utf8');
    for (const asset of Object.values(MODEL_ASSETS)) {
      expect(sw, `sw.js PRECACHE missing model ${asset.file}`).toContain(asset.file);
    }
    for (const asset of Object.values(AUDIO_ASSETS)) {
      expect(sw, `sw.js PRECACHE missing audio ${asset.file}`).toContain(asset.file);
    }
  });
});
