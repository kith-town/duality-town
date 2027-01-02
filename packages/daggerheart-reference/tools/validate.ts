/**
 * `bun run validate`: parse every collection against its schema, then the Kith Framework's dataset
 * checks (`kithtown`): no key written twice in a data file (JSON keeps only the last), slugs unique
 * within a collection, no source cited twice on one row, links resolve, errata resolve. Rows carry
 * no ids (links are slugs), so the kit's id check has nothing to read.
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  type Diagnostic,
  findDuplicateKeys,
  findSelfCitations,
  findSlugCollisions,
  formatDiagnostics
} from 'kithtown'
import { brokenErrata } from '../lib/errata'
import { all, playtest, withPlaytest } from '../lib/index'
import { brokenLinks, dataset } from '../lib/links'
import { COLLECTIONS, type CollectionName } from '../lib/schemas'

const DATA = join(import.meta.dir, '..', 'data')

let failed = 0
for (const name of Object.keys(COLLECTIONS) as CollectionName[]) {
  try {
    const extra = playtest(name).length
    console.log(`✓ ${name}: ${all(name).length}${extra ? ` and ${extra} playtest` : ''}`)
  } catch (err) {
    failed++
    console.error(`✗ ${name}: ${err instanceof Error ? err.message : String(err)}`)
  }
}

/** A row as a message names it: `"Name" (SRD 2.0 p.97)`. */
function labelOf(row: unknown): string {
  const { name, source } = row as { name?: string; source?: { book: string; page: number } }
  return `"${name ?? '?'}"${source ? ` (${source.book} p.${source.page})` : ''}`
}

const keys = readdirSync(DATA, { recursive: true, encoding: 'utf8' })
  .filter(file => file.endsWith('.json'))
  .sort()
  .flatMap(file => findDuplicateKeys(readFileSync(join(DATA, file), 'utf8'), `data/${file}`))
const problems: Diagnostic[] = failed
  ? keys
  : [...keys, ...findSlugCollisions(dataset(), { labelOf }), ...findSelfCitations(dataset())]
if (problems.length) console.error(formatDiagnostics(problems))
else if (!failed) console.log('✓ keys, slugs, citations')
// A name's last word is capitalised, whatever it is ("Get Back Up"), and so are a rule's headings'.
const small = failed
  ? []
  : (Object.keys(COLLECTIONS) as CollectionName[]).flatMap(collection =>
      withPlaytest(collection).flatMap(row => {
        const headings = 'body' in row ? [...row.body.matchAll(/^#+ (.+)$/gm)].map(m => m[1]) : []
        return [row.name, ...headings]
          .filter(name => /\s\p{Ll}[\p{L}’']*$/u.test(name ?? ''))
          .map(name => `${collection}/${row.slug}: "${name}"`)
      })
    )
for (const name of small) console.error(`✗ a name ends in a small word: ${name}`)
// Words are set with the marks of print: “ ” and ’, and a true minus before a number (−2).
const plain = readdirSync(DATA, { recursive: true, encoding: 'utf8' })
  .filter(file => file.endsWith('.json') && !file.startsWith('editions'))
  .flatMap(file => {
    const found: string[] = []
    JSON.parse(readFileSync(join(DATA, file), 'utf8'), (_, value) => {
      if (typeof value === 'string')
        for (const m of value.matchAll(/.{0,20}(?:['"]|(?<![\w–-])-\d).{0,20}/g))
          found.push(`data/${file}: ${m[0]}`)
      return value
    })
    return found
  })
for (const at of plain) console.error(`✗ a straight quote, or a hyphen for a minus: ${at}`)
const broken = failed ? [] : brokenLinks()
for (const b of broken) console.error(`✗ broken link ${b}`)
let badErrata: string[] = []
try {
  badErrata = failed ? [] : brokenErrata()
  if (!failed && !badErrata.length) console.log('✓ errata ledger')
} catch (err) {
  badErrata = [err instanceof Error ? err.message : String(err)]
}
for (const b of badErrata) console.error(`✗ errata ${b}`)
process.exit(
  [failed, problems.length, broken.length, small.length, plain.length, badErrata.length].some(
    Boolean
  )
    ? 1
    : 0
)
