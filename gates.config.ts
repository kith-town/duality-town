/**
 * The one gate registry, read by `bun run check` (profile `full`), pre-push
 * (`--fast`) and CI, through the Kith.town kit's runner (`kithtown/gates`).
 * Add a gate here, never in lefthook.yml or a workflow.
 *
 * `build` runs first, alone, because `sw` and `e2e` read what it writes; if it
 * fails, the rest are skipped (`bun run check --fast` still runs the static ones).
 * The runner itself runs under Bun (it reads this .ts file); the gates' own
 * commands keep the real `node`. `bun run check` runs the rest one at a time
 * (`--jobs=1`), so `test` and `e2e` never compete for the runner.
 */
import { defineGates } from 'kithtown/gates'

const FULL = ['full'] as const
const ALL = ['full', 'fast'] as const

export default defineGates({
  profiles: ['full', 'fast'],
  checks: [
    {
      id: 'build',
      guards: 'the site and its Worker build',
      fix: 'read the Astro error',
      cmd: ['bun', 'run', 'build'],
      first: true,
      profiles: FULL,
    },
    {
      id: 'biome',
      guards: 'format and lint (Biome)',
      fix: 'bun run format, then fix what lint reports',
      cmd: ['bunx', 'biome', 'check', '.'],
      profiles: ALL,
    },
    {
      id: 'typecheck',
      guards: 'TypeScript across the tools, packages, site and bot',
      fix: 'fix the type errors printed',
      cmd: ['bunx', 'tsc', '-b', '.', 'apps/web', 'apps/discord-bot'],
      profiles: ALL,
    },
    {
      id: 'reference',
      guards: 'every SRD record parses, slugs are unique, links and errata resolve',
      fix: 'fix the data file it names',
      cmd: ['bun', '--filter', 'daggerheart-reference', 'validate'],
      profiles: ALL,
    },
    {
      id: 'no-rules-text',
      guards: 'no rules text is tracked (dh-rules is private)',
      fix: 'rules text belongs in dh-rules: git rm --cached it',
      cmd: ['bunx', 'kithtown', 'gates', 'hygiene', '--only=no-rules-text'],
      profiles: ALL,
    },
    {
      id: 'observability',
      guards: 'errors are wired back up from the Worker, the site and the bot',
      fix: 'wire errors back up: tools/check-observability.ts names what is missing',
      cmd: ['bun', 'tools/check-observability.ts'],
      profiles: ALL,
    },
    {
      id: 'test',
      guards: 'every workspace’s tests',
      fix: 'fix the failing test',
      cmd: ['bun', 'run', 'test'],
      profiles: FULL,
    },
    {
      // The worker is written into /sw.js as source (apps/web/src/pwa/source.ts): parse what was built.
      id: 'sw',
      guards: 'the built service worker parses',
      fix: 'keep serviceWorker and strategyFor self-contained (apps/web/src/pwa)',
      cmd: ['node', '--check', 'apps/web/dist/client/sw.js'],
      profiles: FULL,
    },
    {
      // In CI the specs run against the built Worker (apps/web/playwright.config.ts).
      id: 'e2e',
      guards: 'the site end to end in a browser',
      fix: 'read the failing spec in apps/web/e2e (bun run e2e -- <file> to run one)',
      cmd: ['bun', 'run', 'e2e'],
      profiles: FULL,
    },
  ],
})
