import { watch } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vitest/config';

/**
 * Drop-in asset folder support: assets-src/{audio,models,ui} is the single
 * source of truth. This plugin re-scans it (copy to public/assets/, regenerate
 * the manifest + service-worker precache) at startup and on every change, so a
 * dropped file is picked up after a reload — no manual `pnpm assets` in dev.
 */
function dropInAssets(): Plugin {
  let scanned = false;
  const scan = async (label: string): Promise<void> => {
    try {
      // Vite bundles vite.config.ts into node_modules/.vite-temp/, so a relative
      // specifier would resolve there — use an absolute file:// URL instead
      // (the server always runs from the project root).
      const { pathToFileURL } = await import('node:url');
      const specifier = pathToFileURL(`${process.cwd()}/tools/scan-assets.mjs`).href;
      const { scanAssets } = (await import(specifier)) as {
        scanAssets: (opts: { verbose: boolean }) => Promise<unknown>;
      };
      await scanAssets({ verbose: false });
    } catch (err) {
      console.warn(`[assets] ${label} failed:`, err);
    }
  };

  return {
    name: 'drop-in-assets',
    async buildStart() {
      if (scanned || process.env.VITEST) return;
      scanned = true;
      await scan('initial scan');
    },
    configureServer(server) {
      if (process.env.VITEST) return;
      const dir = fileURLToPath(new URL('./assets-src', import.meta.url));
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        watch(dir, { recursive: true }, (_event, filename) => {
          if (!filename || filename.includes('__pycache__')) return;
          clearTimeout(timer);
          timer = setTimeout(() => {
            void scan('dev rescan').then(() => {
              server.ws.send({ type: 'full-reload' });
            });
          }, 150);
        });
      } catch {
        console.warn('[assets] fs.watch unavailable — assets-src/ changes need a dev-server restart.');
      }
    },
  };
}

export default defineConfig({
  base: process.env.PAGES_BASE ?? '/',
  plugins: [dropInAssets()],
  build: {
    target: 'es2023',
    rollupOptions: {
      input: { main: 'index.html', editor: 'model-editor.html', mapeditor: 'map-editor.html' },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
