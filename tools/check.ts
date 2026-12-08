/**
 * The one gate registry (as SU-SRD's tools/check.ts): `bun run check` runs
 * every gate, `--fast` skips the slow ones (pre-push), and CI runs the same
 * list. Add a gate here, never in lefthook.yml or a workflow.
 */
import { spawnSync } from 'node:child_process'

type Gate = { id: string; cmd: string[]; slow?: boolean; fix: string }

const GATES: Gate[] = [
  {
    id: 'biome',
    cmd: ['bunx', 'biome', 'check', '.'],
    fix: 'bun run format, then fix what lint reports',
  },
  {
    id: 'typecheck',
    cmd: ['bunx', 'tsc', '-b', '.', 'apps/web', 'apps/discord-bot'],
    fix: 'fix the type errors printed',
  },
  {
    id: 'reference',
    cmd: ['bun', '--filter', 'daggerheart-reference', 'validate'],
    fix: 'fix the data file it names',
  },
  {
    id: 'no-rules-text',
    cmd: ['bash', '-c', "! git ls-files | grep -E '^rules/.+' | grep -v '^rules/.gitkeep$'"],
    fix: 'rules text belongs in dh-rules: git rm --cached it',
  },
  {
    id: 'observability',
    cmd: ['bun', 'tools/check-observability.ts'],
    fix: 'wire errors back up: tools/check-observability.ts names what is missing',
  },
  { id: 'test', cmd: ['bun', 'run', 'test'], slow: true, fix: 'fix the failing test' },
  { id: 'build', cmd: ['bun', 'run', 'build'], slow: true, fix: 'read the Astro error' },
  {
    // The worker is written into /sw.js as source (apps/web/src/pwa/source.ts): parse what was built.
    id: 'sw',
    cmd: ['node', '--check', 'apps/web/dist/client/sw.js'],
    slow: true,
    fix: 'keep serviceWorker and strategyFor self-contained (apps/web/src/pwa)',
  },
  {
    // After `build`: in CI the specs run against the built Worker (apps/web/playwright.config.ts).
    id: 'e2e',
    cmd: ['bun', 'run', 'e2e'],
    slow: true,
    fix: 'read the failing spec in apps/web/e2e (bun run e2e -- <file> to run one)',
  },
]

const args = process.argv.slice(2)
const fast = args.includes('--fast')
const only = args.filter((a) => !a.startsWith('--'))
const selected = GATES.filter((g) => (only.length ? only.includes(g.id) : !(fast && g.slow)))

const results = selected.map((gate) => {
  const { status } = spawnSync(gate.cmd[0] as string, gate.cmd.slice(1), { stdio: 'inherit' })
  return { gate, ok: status === 0 }
})

console.log('\nGate        Result')
for (const { gate, ok } of results)
  console.log(`${gate.id.padEnd(14)}${ok ? 'pass' : `FAIL  fix: ${gate.fix}`}`)
process.exit(results.every((r) => r.ok) ? 0 : 1)
