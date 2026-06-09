import { resolve } from 'path';
import { defineConfig } from 'vitest/config';

// Pure-logic tests run under Node (the electron/log/** modules are Node-only and
// Electron-free by design — see plan.md Structure Decision). Playwright drives the
// real Electron app separately (playwright.config.ts).
export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve('shared'),
      '@': resolve('src'),
    },
  },
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
  },
});
