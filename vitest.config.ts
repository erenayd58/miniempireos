import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: { alias: { '@core': path.resolve('core'), '@': path.resolve('web/src') } },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000, setupFiles: ['tests/support/workspace.ts'] },
});
