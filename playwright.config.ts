import { defineConfig } from '@playwright/test';

// Serves the built site (npm run build first) and runs the accessibility, request and screenshot tests.
// Locally, set PW_CHANNEL=msedge or chrome to use an installed browser instead of downloading one.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  // New pages get a baseline screenshot on their first run instead of failing.
  updateSnapshots: 'missing',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01 } },
  use: {
    baseURL: 'http://localhost:4330',
    channel: process.env.PW_CHANNEL || undefined,
  },
  projects: [
    { name: 'phone', use: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    // The same Brotli static server Lighthouse CI uses, so tests see what Cloudflare serves.
    command: 'node scripts/serve.ts 4330',
    port: 4330,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
