import { defineConfig, devices } from '@playwright/test';

/**
 * Minimal smoke-test config for the Mission Control E2E pass flagged in
 * DEMO_READINESS.md (Top Blocker #2 / Nice-to-have #3): verify, in a real
 * browser, that the map mounts, telemetry updates, replay scrubs, and the
 * WASM module loads with zero console errors.
 *
 * Point this at whatever server is already serving the built app. The
 * audit already verified `wrangler dev --local --port 8789` (run from the
 * sibling `cloudflare/` directory, after `npm run build` here in
 * mission-control/) serves the app + API from a single origin. Use
 * `wrangler dev --env dev --local --port 8789` specifically -- the default
 * env runs production auth and the gated routes 401 locally, which the
 * smoke test will (correctly) flag. --env dev bypasses that for local runs.
 * override with PLAYWRIGHT_BASE_URL if you're pointing at `vite preview`
 * (default :4173, no live /api, so telemetry will stay at "—") instead.
 */
export default defineConfig({
  testDir: './e2e',
  // Skip macOS AppleDouble resource-fork files (._*) created when the repo was
  // copied onto the external volume; Playwright would otherwise treat them as tests.
  testIgnore: '**/._*',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:8789',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chrome-canary',
      use: {
        ...devices['Desktop Chrome'],
        // Use the real Chrome Canary binary the user confirmed is installed,
        // rather than Playwright's bundled Chromium.
        launchOptions: {
          executablePath:
            process.env.CHROME_CANARY_PATH ??
            '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
        },
      },
    },
  ],
});
