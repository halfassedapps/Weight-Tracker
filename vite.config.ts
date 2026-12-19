/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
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

// GitHub Pages serves index.html with cache-control: max-age=600, and
// browsers/PWA-shortcut webviews can hold onto a cached copy (plus whatever
// hashed JS it references) well past that — a user can be looking at a
// build from several deploys ago with no visible sign anything is wrong.
// Same fix V1 already shipped for this exact bug (see commit 35279b4 there):
// bake this build's commit into index.html's own markup, emit a version.json
// alongside it, and have an inline <head> script fetch that JSON with
// `cache: 'no-store'` on every load — if it disagrees with the commit baked
// into the page just loaded, the page is stale, so force a cache-busting
// reload. version.json's own fetch bypasses HTTP cache entirely, so this
// check always reflects what's actually deployed, not another cached copy.
function versionCheckPlugin(version: string, commit: string): Plugin {
  return {
    name: 'version-check',
    transformIndexHtml(html) {
      return html.replaceAll('__BUILD_COMMIT__', commit)
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version, commit }) })
    },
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
  plugins: [react(), tailwindcss(), versionCheckPlugin(appVersion, gitShortSha())],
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
