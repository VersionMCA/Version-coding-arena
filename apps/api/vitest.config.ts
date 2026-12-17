import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: { alias: [
    { find: /^@arena\/shared$/, replacement: fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)) },
    { find: /^@arena\/shared\/admin$/, replacement: fileURLToPath(new URL('../../packages/shared/src/admin.ts', import.meta.url)) },
  ] },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
