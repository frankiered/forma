import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/** Screen tests against the stand-in API. They use their own ports, and Chrome as it is installed on this computer. `E2E_PORT` moves both, when another run is going on. */
const PORT = Number(process.env.E2E_PORT) || 3211;
export const WEB = `http://localhost:${PORT}`;
export const STAND_IN = `http://127.0.0.1:${PORT + 1400}`;
/** `BUILT=1` tests a real build in its own folder, where the content policy is as strict as on the deployment. */
export const BUILT = !!process.env.BUILT;
/** Where the pictures of every screen go, for someone to look at. */
export const SHOTS = join(__dirname, 'test-results/screens');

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
    { command: 'node tests/e2e/stub-api.mjs', url: `${STAND_IN}/api/v1/health`, env: { STUB_PORT: String(PORT + 1400), STUB_SPEED: '2' } },
    {
      command: BUILT ? `npx next build && npx next start -p ${PORT}` : `npx next dev -p ${PORT}`, url: `${WEB}/offline`, timeout: BUILT ? 600_000 : 180_000,
      // The content policy lets pages talk to this host only. Nothing answers there, so live updates fail and the pages must manage without.
      env: { FORMA_API_STUB: STAND_IN, SUPABASE_URL: STAND_IN.replace('http:', 'https:'), NEXT_TELEMETRY_DISABLED: '1', ...(BUILT ? { FORMA_DIST: '.next-e2e' } : {}) },
    },
  ],
});
