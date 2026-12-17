/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const sharedSrc = fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: [
    { find: /^@arena\/shared$/, replacement: sharedSrc },
    { find: /^@arena\/shared\/admin$/, replacement: fileURLToPath(new URL('../../packages/shared/src/admin.ts', import.meta.url)) },
  ] },
  server: { port: 5173, host: true, proxy: { '/api': process.env.ARENA_API_ORIGIN || 'http://127.0.0.1:4000' } },
  build: { chunkSizeWarningLimit: 4500 },
  worker: { format: 'es' },
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
