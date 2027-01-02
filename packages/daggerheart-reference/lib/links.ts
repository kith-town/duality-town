import { findBrokenLinks, type LinkRule } from 'kithtown'
import { withPlaytest } from './index'
import { COLLECTIONS, type CollectionName, type Entity } from './schemas'

/** One kind of link, typed by the collection it starts from. */
const link = <C extends CollectionName>(
  from: C,
  to: CollectionName,
  slugs: (row: Entity<C>) => readonly string[]
): LinkRule => ({ from, to, slugs: row => slugs(row as Entity<C>) })

/** Every slug one entity uses to point at another (`kithtown`'s link check). */
const LINKS: LinkRule[] = [
  link('classes', 'domains', k => k.domains),
  link('classes', 'subclasses', k => k.subclasses),
  link('subclasses', 'classes', s => [s.class]),
  link('domain-cards', 'domains', c => [c.domain]),
  link('ancestries', 'ancestries', a => (a.variantOf ? [a.variantOf] : []))
]

/** Every collection, playtest entries too, as the kit's checks read a dataset. */
export const dataset = (): Record<string, readonly unknown[]> =>
  Object.fromEntries((Object.keys(COLLECTIONS) as CollectionName[]).map(c => [c, withPlaytest(c)]))

/** Links to an entity that does not exist, as `from/slug -> to/target`. */
export function brokenLinks(): string[] {
  // Only a row's own slug answers, as the site serves no page at a slugified name.
  return findBrokenLinks(dataset(), LINKS, {
    slugsOf: row => [(row as { slug: string }).slug]
  }).map(d => d.message.replace(/: no such entry$/, ''))
}
