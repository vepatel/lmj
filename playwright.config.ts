import { defineConfig } from '@playwright/test';

// Parts of the suite can run at the same time, each with its own port, for example:
//   PW_PORT=4331 npx playwright test --shard=1/3
const PORT = Number(process.env.PW_PORT ?? 4330);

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
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.PW_CHANNEL || undefined,
  },
  projects: [
    { name: 'phone', use: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    // The same Brotli static server Lighthouse CI uses, so tests see what Cloudflare serves.
    command: `node scripts/serve.ts ${PORT}`,
    port: PORT,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
