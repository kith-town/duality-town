/**
 * What a search engine is told about a page: its own address, a description no other page has, and
 * where it sits in the reference. "Daggerheart" is never in a title (DPCGL §2.5, LICENSE.md): a
 * description may say "Daggerheart™ Compatible".
 */
import type { CollectionName, Entity } from 'daggerheart-reference'
import { isPlaytest } from 'daggerheart-reference/playtest'
import { clip, type PreviewKind, plain, previewOf } from '../og/preview'
import { SECTIONS, type Section } from './collections'
import { figuresOf, kindOf } from './entry'
import { canonicalOf, EDITIONS, LATEST, ref } from './srd'

/** About what a search result shows before it cuts a description off. */
const DESCRIPTION_MAX = 155

const COMPATIBLE = `Daggerheart™ Compatible System Reference Document ${LATEST}`

/** A page's one address: a reference page's canonical one, any other page's own. */
export const addressOf = (pathname: string): string => canonicalOf(pathname) ?? pathname

/**
 * An entry's description. Gear that shares a feature (every Quick weapon) shares its text too, so
 * each opens with its name and what it is, and gear with its numbers.
 */
export function entryDescription<C extends CollectionName>(
  collection: C,
  entity: Entity<C>
): string {
  const gear = collection === 'weapons' || collection === 'armor'
  const numbers = gear
    ? `${figuresOf(collection, entity)
        .map(({ name, value }) => `${name} ${value}`)
        .join(', ')}.`
    : ''
  // A weapon with no feature has its Burden for a text, which its numbers have said.
  const text = gear
    ? featureOf(entity as Entity<'weapons'> | Entity<'armor'>)
    : previewOf(collection, entity).body
  return clip(
    [
      `${entity.name}: ${isPlaytest(entity) ? 'Playtest. ' : ''}${kindOf(collection, entity)}.`,
      numbers,
      text
    ]
      .filter(Boolean)
      .join(' '),
    DESCRIPTION_MAX
  )
}

const featureOf = ({ feature }: Entity<'weapons'> | Entity<'armor'>): string =>
  feature ? plain(`${feature.name}: ${feature.text}`) : ''

/** Where the page opens on a list: the sentence of its own that says what it is about. */
const OPENS: Record<string, string> = {
  classes:
    'Each class is divided into two subclasses, each of which further defines and highlights one aspect of its class archetype.',
  death: 'When a PC marks their last Hit Point, they must make a death move.',
  'leveling-up-your-companion':
    'When your character levels up, choose one available option for your companion.'
}

/**
 * A rules section's description: its opening sentences, as many as fit whole. A list, and a
 * sentence that only leads into one, says nothing without the rest.
 */
export function ruleDescription(rule: Entity<'rules'>): string {
  const sentences = rule.body
    .replace(/^\s*(?:[-*•]|\d+\.)\s.*$/gm, '')
    .split(/\n{2,}/)
    .flatMap(p => plain(p).split(/(?<=[.!?][”"’)]*)\s+(?=[A-Z“"])/))
    .filter(s => /[.!?][”"’)]*$/.test(s))
  let said = `${rule.name}: ${OPENS[rule.slug] ?? sentences.shift() ?? ''}`
  for (const next of sentences) {
    if (said.length + next.length + 1 > DESCRIPTION_MAX) break
    said += ` ${next}`
  }
  return clip(said, DESCRIPTION_MAX)
}

/** A list page's description. */
export const listDescription = ({ title, blurb }: Section, count: number): string =>
  `All ${count} ${title.toLowerCase()} in the ${COMPATIBLE}. ${blurb}.`

/** The list a reference entry's page belongs to; undefined for a list's own page, and any other. */
export function listOf(pathname: string): { title: string; path: string } | undefined {
  if (!canonicalOf(pathname)) return undefined
  const parts = pathname.split('/').filter(Boolean)
  if ((EDITIONS as readonly string[]).includes(parts[0] ?? '')) parts.shift()
  const [kind, slug] = parts as [PreviewKind, string?]
  return slug ? { title: titleOf(kind), path: ref(kind) } : undefined
}

const titleOf = (kind: PreviewKind): string =>
  kind === 'rules' ? 'Rules' : (SECTIONS.find(s => s.collection === kind)?.title ?? kind)

/** A page's structured data (schema.org): the site on the home page, the trail on a reference page. */
export function structuredData(
  pathname: string,
  title: string,
  site: string | URL
): object | undefined {
  const url = (path: string) => new URL(path, site).href
  if (pathname === '/')
    return {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Duality.town',
      url: url('/')
    }
  if (!canonicalOf(pathname)) return undefined
  const list = listOf(pathname)
  const trail = [
    { title: 'Reference', path: '/' },
    ...(list ? [list] : []),
    { title, path: addressOf(pathname) }
  ]
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((step, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: step.title,
      item: url(step.path)
    }))
  }
}
