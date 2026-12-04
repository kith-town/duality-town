/**
 * `bun run rules:find <term> [--raw] [--dir=../dh-rules]`: one line per hit,
 * `Book p.N: …snippet…`, from the extracted rules text. Matching is
 * case-insensitive, by prefix, and across line wraps.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const CONTEXT = 110
const args = process.argv.slice(2)
const raw = args.includes('--raw')
const dirArg = args.find((a) => a.startsWith('--dir='))?.slice(6)
const term = args.filter((a) => !a.startsWith('--')).join(' ')
if (!term) {
  console.error('usage: bun run rules:find <term> [--raw] [--dir=<rules dir>]')
  process.exit(2)
}

const candidates = [dirArg, 'rules', '../dh-rules'].filter((d): d is string => !!d)
const root = candidates.find((d) => existsSync(join(d, 'extracted')))
if (!root) {
  console.error(
    'No extracted rules found. Attach daggerheart-town/dh-rules beside this repo, or run rules:extract.',
  )
  process.exit(1)
}
const dir = join(root, 'extracted', raw ? 'raw' : '.')
const pattern = new RegExp(
  `\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}`,
  'gi',
)

for (const file of readdirSync(dir).filter((f) => f.endsWith('.txt'))) {
  const text = readFileSync(join(dir, file), 'utf8')
  for (const chunk of text
    .split(/<!-- page (\d+) -->/)
    .reduce<[string, string][]>((acc, part, i, arr) => {
      if (i % 2 === 1) acc.push([part, arr[i + 1] ?? ''])
      return acc
    }, [])) {
    const [page, body] = chunk
    const flat = body.replace(/([a-z])-\s*\n\s*([a-z])/g, '$1$2').replace(/\s+/g, ' ')
    for (const m of flat.matchAll(pattern)) {
      const start = Math.max(0, m.index - CONTEXT)
      console.log(
        `${basename(file, '.txt')} p.${page}: …${flat.slice(start, m.index + m[0].length + CONTEXT)}…`,
      )
    }
  }
}
