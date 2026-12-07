import adversaries from '../data/adversaries.json'
import ancestries from '../data/ancestries.json'
import armor from '../data/armor.json'
import beastforms from '../data/beastforms.json'
import classes from '../data/classes.json'
import communities from '../data/communities.json'
import consumables from '../data/consumables.json'
import domainCards from '../data/domain-cards.json'
import domains from '../data/domains.json'
import environments from '../data/environments.json'
import items from '../data/items.json'
import rules from '../data/rules.json'
import subclasses from '../data/subclasses.json'
import transformations from '../data/transformations.json'
import weapons from '../data/weapons.json'
import { COLLECTIONS, type CollectionName, type Entity } from './schemas'

export * from './edition'
export * from './errata'
export * from './schemas'

const RAW: Record<CollectionName, unknown> = {
  rules,
  domains,
  'domain-cards': domainCards,
  classes,
  subclasses,
  beastforms,
  ancestries,
  communities,
  transformations,
  weapons,
  armor,
  items,
  consumables,
  adversaries,
  environments,
}

const cache = new Map<CollectionName, unknown[]>()

/** Every entity in a collection, parsed against its schema (once). Throws on bad data. */
export function all<C extends CollectionName>(collection: C): Entity<C>[] {
  let parsed = cache.get(collection)
  if (!parsed) {
    parsed = COLLECTIONS[collection].array().parse(RAW[collection])
    cache.set(collection, parsed)
  }
  return parsed as Entity<C>[]
}

/** One entity by slug, or undefined. */
export function bySlug<C extends CollectionName>(
  collection: C,
  slug: string,
): Entity<C> | undefined {
  return all(collection).find((e) => e.slug === slug)
}
