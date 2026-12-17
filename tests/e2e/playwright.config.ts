import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

/** Runs against the production build served by `vite preview`. Build first: `pnpm --filter @arena/web build`. */
const cwd = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    // Set PW_CHROMIUM_PATH when the preinstalled browser revision differs from the Playwright version.
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
    baseURL: 'http://127.0.0.1:4173',
    headless: true,
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
  },
  webServer: [
    { cwd, command: 'node tests/e2e/start-api.mjs', url: 'http://127.0.0.1:4127/health' },
    { cwd, command: 'pnpm --filter @arena/web preview --host 127.0.0.1 --port 4173 --strictPort',
      env: { ARENA_API_ORIGIN: 'http://127.0.0.1:4127' }, url: 'http://127.0.0.1:4173' },
  ],
});
