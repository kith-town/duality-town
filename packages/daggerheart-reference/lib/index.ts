import adversaries from '../data/adversaries.json'
import ancestries from '../data/ancestries.json'
import classes from '../data/classes.json'
import communities from '../data/communities.json'
import domainCards from '../data/domain-cards.json'
import domains from '../data/domains.json'
import environments from '../data/environments.json'
import subclasses from '../data/subclasses.json'
import { COLLECTIONS, type CollectionName, type Entity } from './schemas'

export * from './schemas'

const RAW: Record<CollectionName, unknown> = {
  domains,
  'domain-cards': domainCards,
  classes,
  subclasses,
  ancestries,
  communities,
  adversaries,
  environments,
}

/** Every entity in a collection, parsed against its schema. Throws on bad data. */
export function all<C extends CollectionName>(collection: C): Entity<C>[] {
  const schema = COLLECTIONS[collection]
  return schema.array().parse(RAW[collection]) as Entity<C>[]
}

/** One entity by slug, or undefined. */
export function bySlug<C extends CollectionName>(
  collection: C,
  slug: string,
): Entity<C> | undefined {
  return all(collection).find((e) => e.slug === slug)
}
