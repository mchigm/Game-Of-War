import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    target: 'es2023',
    rollupOptions: {
      input: { main: 'index.html', editor: 'model-editor.html' },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
