/** `bun run validate`: parse every collection against its schema and check slugs are unique. */

import { all } from '../lib/index'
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
process.exit(failed ? 1 : 0)
