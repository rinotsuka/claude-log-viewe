import { defineConfig } from '@playwright/test';

// Playwright-for-Electron drives the built app for the quickstart V1–V6 flows.
// Electron is launched per-test via electron.launch() inside tests/e2e/**.
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    trace: 'retain-on-failure',
  },
});
