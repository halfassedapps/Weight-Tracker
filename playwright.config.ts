import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/integration',
  fullyParallel: true,
  reporter: 'list',
  use: {
    // vite.config.ts sets `base: '/Weight-Tracker/'` for builds (this repo
    // deploys to a GitHub Pages *project* site, not a root site) — `vite
    // preview` serves the built dist/ at that same subpath, so tests have to
    // target it too, or they'd be exercising a URL the real deploy never has.
    baseURL: 'http://localhost:4173/Weight-Tracker/',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npm run preview -- --port 4173',
    url: 'http://localhost:4173/Weight-Tracker/',
    reuseExistingServer: !process.env.CI,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
