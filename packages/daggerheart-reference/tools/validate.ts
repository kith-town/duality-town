/**
 * `bun run validate`: parse every collection against its schema, then the SRD.town kit's dataset
 * checks (`@srdtown/core`): slugs unique within a collection, links resolve, errata resolve.
 */

import { findSlugCollisions, formatDiagnostics } from '@srdtown/core'
import { brokenErrata } from '../lib/errata'
import { all } from '../lib/index'
import { brokenLinks, dataset } from '../lib/links'
import { COLLECTIONS, type CollectionName } from '../lib/schemas'

let failed = 0
for (const name of Object.keys(COLLECTIONS) as CollectionName[]) {
  try {
    console.log(`✓ ${name}: ${all(name).length}`)
  } catch (err) {
    failed++
    console.error(`✗ ${name}: ${err instanceof Error ? err.message : String(err)}`)
  }
}
const collisions = failed ? [] : findSlugCollisions(dataset())
if (collisions.length) console.error(formatDiagnostics(collisions))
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
process.exit(failed || collisions.length || broken.length || badErrata.length ? 1 : 0)
