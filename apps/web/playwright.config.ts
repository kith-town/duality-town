import { defineConfig } from '@playwright/test'
import { sitePreset } from 'jrvs-works-ci/playwright'

/**
 * The site's end-to-end specs, on the family's shared preset
 * (`jrvs-works-ci/playwright`: specs are `e2e/*.e2e.ts`, a desktop and a
 * Pixel 7 run every spec, a test that passes only on a retry fails CI,
 * service workers are blocked).
 *
 * - CI serves the BUILT site with `astro preview` (the Worker that deploys),
 *   after the `build` gate has made it. Locally the specs run against
 *   `astro dev` on the same port (beside any dev server already running on
 *   its own port: `--ignore-lock`), reused when one is on this port.
 * - No traces: the suite runs in the check, where a trace per retry costs
 *   more than it tells.
 */
const port = 4399

/** `E2E_SHARD=1/3` runs that part of the specs: CI splits them over runners. */
const [part, parts] = (process.env.E2E_SHARD ?? '').split('/').map(Number)
const shard = part && parts ? { current: part, total: parts } : null

export default defineConfig(
  sitePreset({
    port,
    dev: `bunx astro dev --port ${port} --ignore-lock`,
    ci: `[ -d .cloudflare/output ] || bun run build; bunx astro preview --port ${port} --ignore-lock`,
    ready: '/build/',
    overrides: { shard, use: { trace: 'off' } }
  })
)
