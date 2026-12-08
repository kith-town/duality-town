#!/usr/bin/env bun
/**
 * check-observability — can an error be seen at all? (as SU-SRD's gate of the
 * same name). Workers Issues is the error tracker (apps/web/src/server/errors.ts)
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

const ROOT = resolve(import.meta.dir, '..')
const WORKERS = ['apps/web/wrangler.jsonc', 'apps/discord-bot/wrangler.jsonc']
const MODULE_PATH = 'apps/web/src/lib/observability.ts'
const LAYOUT_PATH = 'apps/web/src/layouts/Base.astro'
const WORKER_PATH = 'apps/web/src/worker.ts'

const failures: string[] = []
const fail = (message: string) => failures.push(`  ${message}`)

function read(path: string): string | null {
  const full = join(ROOT, path)
  return existsSync(full) ? readFileSync(full, 'utf8') : null
}

/** A TS module as code, comments stripped; null when absent. */
function code(path: string): string | null {
  const text = read(path)
  return text === null ? null : new Bun.Transpiler({ loader: 'ts' }).transformSync(text)
}

type Observability = {
  observability?: {
    enabled?: boolean
    traces?: { enabled?: boolean }
    issues?: { enabled?: boolean }
  }
  upload_source_maps?: boolean
}

for (const path of WORKERS) {
  const text = read(path)
  if (text === null) {
    fail(`${path} is missing`)
    continue
  }
  const config = Bun.JSONC.parse(text) as Observability
  if (config.observability?.enabled !== true)
    fail(`${path} does not turn on "observability" (Workers Logs)`)
  if (config.observability?.traces?.enabled !== true)
    fail(`${path} does not turn on "observability.traces"`)
  if (config.observability?.issues?.enabled !== true)
    fail(`${path} does not turn on "observability.issues": its errors would be grouped by nothing`)
  if (config.upload_source_maps !== true)
    fail(`${path} does not set "upload_source_maps": its stacks would name the bundle`)
}

const module = code(MODULE_PATH)
if (module === null) fail(`observability module missing at ${MODULE_PATH}`)
else if (!/\bERROR_REPORT_PATH\b/.test(module))
  fail(`${MODULE_PATH} does not post to ERROR_REPORT_PATH`)

// The layout's own <script> blocks, comments stripped.
const layout = read(LAYOUT_PATH)
const scripts = [...(layout ?? '').matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map(([, body]) => new Bun.Transpiler({ loader: 'ts' }).transformSync(body ?? ''))
  .join('\n')
if (!/\binitBrowserObservability\(/.test(scripts))
  fail(`${LAYOUT_PATH} never calls initBrowserObservability(): no page would report`)

const worker = code(WORKER_PATH)
if (worker === null) fail(`no Worker at ${WORKER_PATH}`)
else if (!/\bhandleErrorReport\(/.test(worker) || !/\bERROR_REPORT_PATH\b/.test(worker))
  fail(`${WORKER_PATH} never routes ERROR_REPORT_PATH to handleErrorReport(): reports reach a 404`)

console.log('Checking observability wiring (wrangler → module → layout → Worker)…')
if (failures.length > 0) {
  console.error(`\n✗ observability wiring failed:\n${failures.join('\n')}\n`)
  process.exit(1)
}
console.log('✓ observability wiring OK')
