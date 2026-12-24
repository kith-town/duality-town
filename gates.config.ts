/**
 * The one gate registry, read by `bun run check` (profile `full`), pre-push
 * (`--fast`) and CI, through the Kith Framework's runner (`kithtown/gates`).
 * Add a gate here, never in lefthook.yml or a workflow.
 *
 * `build` runs first, alone, because `sw` and `e2e` read what it writes; if it
 * fails, the rest are skipped (`bun run check --fast` still runs the static ones).
 * The runner itself runs under Bun (it reads this .ts file); the gates' own
 * commands keep the real `node`. `bun run check` runs the rest one at a time
 * (`--jobs=1`), so `test` and `e2e` never compete for the runner. The kit's
 * built-in gates (`observability`, `fileSize`, …) run in-process, configured here.
 */
import {
  bundleSize,
  type CheckSpec,
  defineGates,
  docDrift,
  fileSize,
  migrations,
  observability,
  styleScale,
  testLayout,
  workflows
} from 'kithtown/gates'

const FULL = ['full'] as const
const ALL = ['full', 'fast'] as const

const CHECKS: readonly CheckSpec[] = [
  {
    id: 'build',
    guards: 'the site and its Worker build',
    fix: 'read the Astro error',
    cmd: ['bun', 'run', 'build'],
    first: true,
    profiles: FULL
  },
  {
    id: 'biome',
    guards: 'format and lint (Biome)',
    fix: 'bun run format, then fix what lint reports',
    cmd: ['bunx', 'biome', 'check', '.'],
    profiles: ALL
  },
  {
    // Writes Astro's types first (`astro sync`): a fresh checkout has none until it builds.
    id: 'typecheck',
    guards: 'TypeScript across the tools, packages, site and bot',
    fix: 'fix the type errors printed',
    cmd: ['bun', 'run', 'typecheck'],
    profiles: ALL
  },
  {
    id: 'reference',
    guards: 'every SRD record parses, slugs are unique, links and errata resolve',
    fix: 'fix the data file it names',
    cmd: ['bun', '--filter', 'daggerheart-reference', 'validate'],
    profiles: ALL
  },
  styleScale({
    guards: 'text is one of the eight sizes in global.css (12px is the smallest)',
    fix: 'use the nearest --fs-* token in the file it names',
    text: {
      tokens: ['note', 'small', 'text', 'block', 'section', 'page', 'figure', 'big'].map(
        name => `--fs-${name}`
      ),
      except: [{ selector: /\.seal\b/, why: 'in the drawing’s own units, not the page’s' }]
    },
    // About two thirds of the files scanned when the gate landed: a catastrophe floor.
    floor: 125,
    // The kit's own list, and what is set for paper.
    skipFile:
      /(?:(?:^|\/)(?:__tests__|e2e|test|generated|og)\/|\.(?:test|e2e|gen|generated|d)\.[^.]+$|print)/,
    profiles: ALL
  }),
  {
    id: 'no-rules-text',
    guards: 'no rules text is tracked (dh-rules is private)',
    fix: 'rules text belongs in dh-rules: git rm --cached it',
    cmd: ['bunx', 'kithtown', 'gates', 'hygiene', '--only=no-rules-text'],
    profiles: ALL
  },
  observability({
    module: 'apps/web/src/lib/observability.ts',
    // Every page starts it: the layout's own <script> blocks.
    entries: ['apps/web/src/layouts/Base.astro'],
    worker: 'apps/web/src/worker.ts',
    routesReportPath: true,
    // Both Workers: Logs, Issues, source maps and traces (the site's request timings read them).
    wranglers: {
      web: 'apps/web/cloudflare.config.ts',
      'discord-bot': 'apps/discord-bot/cloudflare.config.ts'
    },
    traces: true,
    guards: 'errors are wired back up from the Worker, the site and the bot',
    profiles: ALL
  }),
  fileSize({
    max: 600,
    // Files over 600 lines when the gate landed, each held at that size: lower an entry when
    // its file shrinks, delete it once within 600. Never raise one, never add one: split it.
    overBudget: {
      'apps/discord-bot/src/commands.ts': 908,
      'apps/web/src/builder/character.ts': 1037,
      'apps/web/src/builder/demiplane.ts': 1024
    },
    // About two thirds of the 164 files scanned when the gate landed: a catastrophe floor.
    floor: 100,
    profiles: ALL
  }),
  // About two thirds of the 61 test files when the gate landed: a catastrophe floor.
  testLayout({ floor: 40, script: 'bun test', profiles: ALL }),
  migrations({ dir: 'apps/web/migrations', profiles: ALL }),
  workflows({ profiles: ALL }),
  // `size`: every session loads AGENTS.md (through CLAUDE.md), so its characters are capped.
  docDrift({ registry: () => CHECKS, size: { claudeMd: 4_000 }, profiles: ALL }),
  {
    id: 'test',
    guards: 'every workspace’s tests',
    fix: 'fix the failing test',
    cmd: ['bun', 'run', 'test'],
    profiles: FULL
  },
  // The built JavaScript's weight, a ratchet: about a tenth over the build when the gate landed
  // (2.4 MB in 40 chunks, the largest the Campaigns party chunk at 1.26 MB). Lower it as the
  // build shrinks; raise it only on purpose, said in the PR.
  bundleSize({
    dir: 'apps/web/.cloudflare/output/v1/workers/default/assets/_astro',
    maxBytes: 2700 * 1024,
    maxLargest: 1400 * 1024,
    profiles: FULL
  }),
  {
    // The worker is written into /sw.js as source (apps/web/src/pwa/source.ts): parse what was built.
    id: 'sw',
    guards: 'the built service worker parses',
    fix: 'keep serviceWorker and strategyFor self-contained (apps/web/src/pwa)',
    cmd: ['node', '--check', 'apps/web/.cloudflare/output/v1/workers/default/assets/sw.js'],
    profiles: FULL
  },
  {
    // In CI the specs run against the built Worker (apps/web/playwright.config.ts).
    id: 'e2e',
    guards: 'the site end to end in a browser',
    fix: 'read the failing spec in apps/web/e2e (bun run e2e -- <file> to run one)',
    cmd: ['bun', 'run', 'e2e'],
    profiles: FULL
  }
]

export default defineGates({
  profiles: ['full', 'fast'],
  checks: CHECKS
})
