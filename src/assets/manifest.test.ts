import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AUDIO_ASSETS, AUDIO_BASE_URL, MODEL_ASSETS, MODEL_BASE_URL } from './manifest.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));

describe('asset manifest (drop-in contract)', () => {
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

  it('has unique file names and non-empty entries', () => {
    const models = Object.values(MODEL_ASSETS).map((a) => a.file);
    const audio = Object.values(AUDIO_ASSETS).map((a) => a.file);
    expect(new Set(models).size).toBe(models.length);
    expect(new Set(audio).size).toBe(audio.length);
    for (const f of [...models, ...audio]) expect(f.length).toBeGreaterThan(0);
  });
});
