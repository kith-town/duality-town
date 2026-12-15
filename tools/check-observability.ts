#!/usr/bin/env bun
/**
 * check-observability — can an error be seen at all? (as SU-SRD's gate of the
 * same name), on the kit's checks (`kithtown/worker/errors/check`). Workers Issues is the error tracker
 * and needs nothing in code, so every way to go blind is wiring, and each looks
 * exactly like a healthy site with no errors. This gate asserts:
 *
 *   1. both Workers' wrangler.jsonc turn on observability, traces and issues,
 *      and upload their source maps;
 *   2. the browser module posts to `ERROR_REPORT_PATH`;
 *   3. every page starts it: `Base.astro` calls `initBrowserObservability()`;
 *   4. the Worker answers `ERROR_REPORT_PATH` with `handleErrorReport()`.
 *
 * TypeScript is read parsed (`Bun.Transpiler` drops comments), so an init
 * commented out does not pass.
 *
 * Usage: bun tools/check-observability.ts
 */
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { wiringProblems, wranglerProblems } from 'kithtown/worker/errors/check'

const ROOT = resolve(import.meta.dir, '..')
const WORKERS = { web: 'apps/web/wrangler.jsonc', 'discord-bot': 'apps/discord-bot/wrangler.jsonc' }
const MODULE_PATH = 'apps/web/src/lib/observability.ts'
const LAYOUT_PATH = 'apps/web/src/layouts/Base.astro'
const WORKER_PATH = 'apps/web/src/worker.ts'

function read(path: string): string | null {
  const full = join(ROOT, path)
  return existsSync(full) ? readFileSync(full, 'utf8') : null
}

/** TypeScript as code, comments stripped; null when absent. */
const transpile = (text: string) => new Bun.Transpiler({ loader: 'ts' }).transformSync(text)
const code = (path: string): string | null => {
  const text = read(path)
  return text === null ? null : transpile(text)
}

type Observability = Parameters<typeof wranglerProblems>[1] & {
  observability?: { traces?: { enabled?: boolean } }
}

const failures: string[] = []
for (const [app, path] of Object.entries(WORKERS)) {
  const text = read(path)
  if (text === null) {
    failures.push(`${path} is missing`)
    continue
  }
  const config = Bun.JSONC.parse(text) as Observability
  failures.push(...wranglerProblems(app, config))
  // Beyond the kit's list: traces, which the site's request timings read.
  if (config.observability?.traces?.enabled !== true)
    failures.push(`${app}: wrangler.jsonc does not turn on "observability.traces"`)
}

// The layout's own <script> blocks, comments stripped.
const layout = read(LAYOUT_PATH)
const scripts =
  layout === null
    ? null
    : [...layout.matchAll(/<script>([\s\S]*?)<\/script>/g)]
        .map(([, body]) => transpile(body ?? ''))
        .join('\n')
failures.push(
  ...wiringProblems({
    module: { path: MODULE_PATH, code: code(MODULE_PATH) },
    entries: [{ path: LAYOUT_PATH, code: scripts }],
    worker: { path: WORKER_PATH, code: code(WORKER_PATH) },
  }),
)

// Beyond the kit's list: the Worker routes the report's own path, not just any path.
const worker = code(WORKER_PATH)
if (worker !== null && !/\bERROR_REPORT_PATH\b/.test(worker))
  failures.push(`${WORKER_PATH} never routes ERROR_REPORT_PATH: reports would reach a 404`)

console.log('Checking observability wiring (wrangler → module → layout → Worker)…')
if (failures.length > 0) {
  console.error(`\n✗ observability wiring failed:\n${failures.map((f) => `  ${f}`).join('\n')}\n`)
  process.exit(1)
}
console.log('✓ observability wiring OK')
