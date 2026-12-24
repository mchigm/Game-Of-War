import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: process.env.PAGES_BASE ?? '/',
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
