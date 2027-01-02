/**
 * The SRD collections the builder reads, imported as JSON so the island does not
 * pull zod or the collections it never shows (rules, adversaries, environments).
 * The `reference` gate has already parsed every file against its schema. The Void's playtest entries
 * follow the SRD's, and say so wherever they are offered (`isPlaytest`).
 */
import type { Entity } from 'daggerheart-reference'
import ancestriesJson from 'daggerheart-reference/data/ancestries.json'
import armorJson from 'daggerheart-reference/data/armor.json'
import beastformsJson from 'daggerheart-reference/data/beastforms.json'
import classesJson from 'daggerheart-reference/data/classes.json'
import communitiesJson from 'daggerheart-reference/data/communities.json'
import consumablesJson from 'daggerheart-reference/data/consumables.json'
import domainCardsJson from 'daggerheart-reference/data/domain-cards.json'
import domainsJson from 'daggerheart-reference/data/domains.json'
import itemsJson from 'daggerheart-reference/data/items.json'
import playtestClassesJson from 'daggerheart-reference/data/playtest/classes.json'
import playtestCardsJson from 'daggerheart-reference/data/playtest/domain-cards.json'
import playtestDomainsJson from 'daggerheart-reference/data/playtest/domains.json'
import playtestSubclassesJson from 'daggerheart-reference/data/playtest/subclasses.json'
import subclassesJson from 'daggerheart-reference/data/subclasses.json'
import transformationsJson from 'daggerheart-reference/data/transformations.json'
import weaponsJson from 'daggerheart-reference/data/weapons.json'
import { isPlaytest } from 'daggerheart-reference/playtest'

export type Class = Entity<'classes'>
export type Subclass = Entity<'subclasses'>
export type Ancestry = Entity<'ancestries'>
export type Community = Entity<'communities'>
export type DomainCard = Entity<'domain-cards'>
export type Weapon = Entity<'weapons'>
export type Armor = Entity<'armor'>
export type Transformation = Entity<'transformations'>
export type Beastform = Entity<'beastforms'>

export const CLASSES = [...classesJson, ...playtestClassesJson] as unknown as Class[]
export const SUBCLASSES = [...subclassesJson, ...playtestSubclassesJson] as unknown as Subclass[]
/** Ancestries a character can take: Elemental Kin is only the heading for its four kinds. */
export const ANCESTRIES = (ancestriesJson as unknown as Ancestry[])
  .filter(a => a.features.length === 2)
  .sort((a, b) => a.name.localeCompare(b.name))
export const COMMUNITIES = communitiesJson as unknown as Community[]
/** What each domain is, in the SRD's first sentence about it. */
export const DOMAIN_GLOSS: Record<string, string> = Object.fromEntries(
  ([...domainsJson, ...playtestDomainsJson] as unknown as Entity<'domains'>[]).map(x => [
    x.slug,
    x.description.match(/^.*?\.(\*\*)?(?=\s|$)/)?.[0] ?? ''
  ])
)
/** Loot and consumables (SRD p.76-81), by name and rules text. */
export const ITEMS = itemsJson as unknown as { slug: string; name: string; text: string }[]
export const CONSUMABLES = consumablesJson as unknown as {
  slug: string
  name: string
  text: string
}[]
const consumable = (slug: string) => CONSUMABLES.find(x => x.slug === slug)?.text ?? ''
/** What each starting potion does, in the SRD's words. */
export const POTION_RULE = {
  health: consumable('minor-health-potion'),
  stamina: consumable('minor-stamina-potion')
}
export const DOMAIN_CARDS = [...domainCardsJson, ...playtestCardsJson] as unknown as DomainCard[]
export const WEAPONS = weaponsJson as unknown as Weapon[]
export const ARMOR = armorJson as unknown as Armor[]
/** Optional cards held beside heritage (SRD 2.0 p.42): at most one per character. */
export const TRANSFORMATIONS = transformationsJson as unknown as Transformation[]
/** The Druid's Beastform options (SRD 2.0 p.15-18), in the SRD's order. */
export const BEASTFORMS = beastformsJson as unknown as Beastform[]

/**
 * Where an entry is, for its note and for paper: its SRD page, or the playtest file it is in and the
 * page there, which the sheet tags (`Playtest.tsx`).
 */
export type Page = number | string
export const pageOf = ({ source }: { source: { book: string; page: number } }): Page =>
  isPlaytest({ source }) ? `${source.book} p.${source.page}` : source.page

function index<T extends { slug: string }>(list: T[]): Map<string, T> {
  return new Map(list.map(e => [e.slug, e]))
}
const BY = {
  classes: index(CLASSES),
  subclasses: index(SUBCLASSES),
  ancestries: index(ANCESTRIES),
  communities: index(COMMUNITIES),
  cards: index(DOMAIN_CARDS),
  weapons: index(WEAPONS),
  armor: index(ARMOR),
  transformations: index(TRANSFORMATIONS),
  beastforms: index(BEASTFORMS)
}

export const find = {
  class: (slug: string | null) => (slug ? BY.classes.get(slug) : undefined),
  subclass: (slug: string | null) => (slug ? BY.subclasses.get(slug) : undefined),
  ancestry: (slug: string | null) => (slug ? BY.ancestries.get(slug) : undefined),
  community: (slug: string | null) => (slug ? BY.communities.get(slug) : undefined),
  card: (slug: string | null) => (slug ? BY.cards.get(slug) : undefined),
  weapon: (slug: string | null) => (slug ? BY.weapons.get(slug) : undefined),
  armor: (slug: string | null) => (slug ? BY.armor.get(slug) : undefined),
  transformation: (slug: string | null) => (slug ? BY.transformations.get(slug) : undefined),
  beastform: (slug: string | null) => (slug ? BY.beastforms.get(slug) : undefined)
}

/** The two class items, from the SRD's "A or B" line. */
export function classItems(cls: Class | undefined): string[] {
  if (!cls) return []
  const parts = cls.classItems.split(' or ')
  if (parts.length !== 2) return [cls.classItems]
  return parts.map(p => p.charAt(0).toUpperCase() + p.slice(1))
}
