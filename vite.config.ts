/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

// Footer version: package.json's semver plus the short commit it was built
// from, so every deploy is identifiable without a manual version bump.
const appVersion: string = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version
function gitShortSha(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return 'dev'
  }
}

// https://vite.dev/config/
export default defineConfig({
  // Served from https://halfassedapps.github.io/Weight-Tracker/ (a GitHub
  // Pages *project* site, not a user/org root site) — asset URLs need this
  // subpath prefix or they 404 once deployed. This repo took over the
  // "Weight-Tracker" name/path from V1 in a cutover; V1 now lives at
  // Weight-TrackerV1. Set unconditionally (not just for `vite build`):
  // `vite preview` serves the already-built dist/ files using its OWN
  // base, which must match what's baked into them, or asset requests 404
  // (preview then masks that as a 200 by falling back to index.html for
  // the unmatched path, which is a confusing failure mode if this
  // regresses — check for that first). `vite dev` serves everything under
  // this same subpath locally too, which is intentional consistency, not
  // a side effect.
  base: '/Weight-Tracker/',
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_COMMIT__: JSON.stringify(gitShortSha()),
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    exclude: ['**/node_modules/**', '**/tests/integration/**'],
  },
})
