import { defineConfig, devices } from '@playwright/test'

/**
 * The site's end-to-end specs (as SU-SRD's `apps/web/playwright.config.ts`).
 *
 * - Specs are `e2e/*.e2e.ts`, not `.test.ts`, so `bun test` never runs them.
 * - CI serves the BUILT site with `wrangler dev` (the Worker that deploys),
 *   after the `build` gate has made `dist/`. Locally the specs run against
 *   `astro dev` on the same port (beside any dev server already running on
 *   its own port: `--ignore-lock`), reused when one is on this port.
 * - Service workers are blocked: one activating mid-navigation can abort a
 *   `page.goto`.
 * - Every spec runs on a desktop Chromium and again as a Pixel 7, because the
 *   wizard and the sheet lay out differently on a phone.
 * - In CI a test that passes only on a retry fails the run.
 */
const ci = Boolean(process.env.CI)
const port = 4399
const url = `http://localhost:${port}`

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  testMatch: /.*\.e2e\.ts$/,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  failOnFlakyTests: ci,
  workers: ci ? 2 : undefined,
  reporter: ci ? [['github'], ['list']] : 'list',
  use: {
    baseURL: url,
    trace: 'off',
    screenshot: 'only-on-failure',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: ci
      ? `[ -d dist ] || bun run build; bunx wrangler dev --port ${port}`
      : `bunx astro dev --port ${port} --ignore-lock`,
    url: `${url}/build/`,
    reuseExistingServer: !ci,
    timeout: 240_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
})
