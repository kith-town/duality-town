/**
 * `bun --filter daggerheart-reference edition:snapshot`: freeze the current edition's data in
 * `data/editions/<version>.json` and list every frozen edition in `lib/snapshots.ts`.
 *
 * Run it before importing a new SRD edition (docs/architecture/dataset-api.md, "New SRD
 * version"); the edition diff then compares the frozen copy with the new import.
 */
import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { snapshotOfCurrent } from '../lib/editions'

const root = join(import.meta.dir, '..')
const dir = join(root, 'data/editions')
const snap = snapshotOfCurrent()
const file = `${snap.edition.version}.json`
writeFileSync(join(dir, file), `${JSON.stringify(snap, null, 2)}\n`)
console.log(`✓ data/editions/${file}`)

const files = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .sort()
const ident = (f: string) => `srd_${f.replace(/\.json$/, '').replace(/\W/g, '_')}`
const src = `/**
 * Superseded SRD editions, frozen in \`data/editions/<version>.json\`. Written by
 * \`bun --filter daggerheart-reference edition:snapshot\` before a new edition is imported;
 * never edit by hand.
 */
${files.map((f) => `import ${ident(f)} from '../data/editions/${f}'\n`).join('')}
export const SNAPSHOTS: unknown[] = [${files.map(ident).join(', ')}]
`
writeFileSync(join(root, 'lib/snapshots.ts'), src)
console.log(`✓ lib/snapshots.ts (${files.length} edition${files.length === 1 ? '' : 's'})`)
console.log('Next: update EDITION in lib/edition.ts, then re-import the new SRD.')
