import { defineConfig, devices } from '@playwright/test';

/** Screen tests against the stand-in API. They use their own ports, and Chrome as it is installed on this computer. */
export const WEB = 'http://localhost:3211';
export const STAND_IN = 'http://127.0.0.1:4611';
/** `BUILT=1` tests a real build in its own folder, where the content policy is as strict as on the deployment. */
export const BUILT = !!process.env.BUILT;

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '*.spec.ts',
  outputDir: 'test-results/playwright',
  // One at a time: this computer is short on memory, and the development server builds each page on its first visit.
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: 'list',
  use: { baseURL: WEB, channel: 'chrome', actionTimeout: 15_000, trace: 'retain-on-failure', serviceWorkers: 'block', locale: 'en-US' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, userAgent: devices['iPhone 14'].userAgent } },
  ],
  webServer: [
    { command: 'node tests/e2e/stub-api.mjs', url: `${STAND_IN}/api/v1/health`, env: { STUB_PORT: '4611', STUB_SPEED: '2' } },
    {
      command: BUILT ? 'npx next build && npx next start -p 3211' : 'npx next dev -p 3211', url: `${WEB}/offline`, timeout: BUILT ? 600_000 : 180_000,
      env: { FORMA_API_STUB: STAND_IN, NEXT_TELEMETRY_DISABLED: '1', ...(BUILT ? { FORMA_DIST: '.next-e2e' } : {}) },
    },
  ],
});
