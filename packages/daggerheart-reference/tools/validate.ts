/** `bun run validate`: parse every collection against its schema, check slugs are unique and links resolve. */

import { all } from '../lib/index'
import { brokenLinks } from '../lib/links'
import { COLLECTIONS, type CollectionName } from '../lib/schemas'

let failed = 0
for (const name of Object.keys(COLLECTIONS) as CollectionName[]) {
  try {
    const entities = all(name)
    const seen = new Set<string>()
    for (const e of entities) {
      if (seen.has(e.slug)) throw new Error(`duplicate slug ${e.slug}`)
      seen.add(e.slug)
    }
    console.log(`✓ ${name}: ${entities.length}`)
  } catch (err) {
    failed++
    console.error(`✗ ${name}: ${err instanceof Error ? err.message : String(err)}`)
  }
}
const broken = failed ? [] : brokenLinks()
for (const b of broken) console.error(`✗ broken link ${b}`)
process.exit(failed || broken.length ? 1 : 0)
