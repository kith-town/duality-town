/**
 * The reference lists' power tools: filter chips by field, and the domain cards' deck view.
 * The pages render the chips and tag each row with `data-f`; the page script narrows rows
 * with `matches`.
 */
import type { CollectionName, Entity } from 'daggerheart-reference'
import type { Facet } from './listFilter'
import { all } from './srd'

/** `Very Close` → `very-close`: a token value never holds a space. */
export const tokenOf = (s: string | number) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const TIERS = [1, 2, 3, 4]
const tierFacet: Facet = {
  key: 'tier',
  label: 'Tier',
  values: TIERS.map(t => ({ value: String(t), label: String(t) }))
}
/** Distinct values in a fixed order, or sorted. */
const facetOf = (key: string, label: string, values: string[], order?: string[]): Facet => {
  const set = [...new Set(values)]
  const sorted = order ? order.filter(v => set.includes(v)) : set.sort()
  return { key, label, values: sorted.map(v => ({ value: tokenOf(v), label: cap(v) })) }
}
const RANGES = ['Melee', 'Very Close', 'Close', 'Far', 'Very Far']

/** The chip groups for a collection's list page, in the order they show. */
export function facetsFor(collection: CollectionName): Facet[] {
  switch (collection) {
    case 'adversaries':
      return [
        tierFacet,
        facetOf(
          'type',
          'Type',
          all('adversaries').map(a => a.type)
        )
      ]
    case 'environments':
      return [
        tierFacet,
        facetOf(
          'type',
          'Type',
          all('environments').map(e => e.type)
        )
      ]
    case 'weapons': {
      const w = all('weapons')
      return [
        facetOf('slot', 'Slot', ['primary', 'secondary']),
        tierFacet,
        facetOf(
          'trait',
          'Trait',
          w.map(x => x.trait)
        ),
        facetOf(
          'range',
          'Range',
          w.map(x => x.range),
          RANGES
        ),
        facetOf(
          'burden',
          'Burden',
          w.map(x => x.burden)
        ),
        facetOf(
          'damage',
          'Damage',
          w.map(x => x.damage.type)
        )
      ]
    }
    case 'armor':
    case 'beastforms':
      return [tierFacet]
    case 'domain-cards': {
      const cards = all('domain-cards')
      return [
        {
          key: 'class',
          label: 'Class',
          values: all('classes').map(c => ({ value: c.slug, label: c.name }))
        },
        facetOf(
          'domain',
          'Domain',
          cards.map(c => c.domain)
        ),
        {
          key: 'level',
          label: 'Level',
          values: Array.from({ length: 10 }, (_, i) => ({
            value: String(i + 1),
            label: String(i + 1)
          }))
        },
        facetOf(
          'type',
          'Type',
          cards.map(c => c.type)
        )
      ]
    }
    default:
      return []
  }
}

/** The classes whose domains hold a domain: a card is in those classes' decks. */
export function classesOfDomain(domain: string): string[] {
  return all('classes')
    .filter(c => c.domains.includes(domain))
    .map(c => c.slug)
}

/** A row's `data-f`. Entities of collections without chips carry none. */
export function tokensFor<C extends CollectionName>(collection: C, entity: Entity<C>): string {
  const e = entity as Record<string, unknown>
  const t: string[] = []
  if (typeof e.tier === 'number') t.push(`tier:${e.tier}`)
  if (collection === 'adversaries' || collection === 'environments')
    t.push(`type:${tokenOf(e.type as string)}`)
  if (collection === 'weapons') {
    const w = entity as Entity<'weapons'>
    t.push(
      `slot:${w.slot}`,
      `trait:${w.trait}`,
      `range:${tokenOf(w.range)}`,
      `burden:${tokenOf(w.burden)}`,
      `damage:${tokenOf(w.damage.type)}`
    )
  }
  if (collection === 'weapons' || collection === 'armor') {
    const { feature } = entity as Entity<'weapons'> | Entity<'armor'>
    if (feature) t.push(`feature:${tokenOf(feature.name)}`)
  }
  if (collection === 'domain-cards') {
    const c = entity as Entity<'domain-cards'>
    t.push(
      `domain:${c.domain}`,
      `level:${c.level}`,
      `type:${c.type}`,
      ...classesOfDomain(c.domain).map(k => `class:${k}`)
    )
  }
  return t.join(' ')
}

/** A card's list, one after another: "- Gain Hope\n- Clear a Stress" reads "Gain Hope; Clear a Stress". */
const inLine = (text: string) =>
  text
    .replace(/[*#_]/g, '')
    .split(/\n+/)
    .map(line => ({
      item: /^\s*(?:[-•]|\d+\.)\s+/.test(line),
      said: line.replace(/^\s*(?:[-•]|\d+\.)\s+/, '').trim()
    }))
    .filter(line => line.said)
    .reduce((all, { item, said }, i, lines) => {
      if (!all) return said
      return lines[i - 1]?.item && item
        ? `${all.replace(/[.;,]$/, '')}; ${said}`
        : `${lines[i - 1]?.item ? all.replace(/(?<![.!?])$/, '.') : all} ${said}`
    }, '')

/**
 * What a card says, in a row of a list: whole sentences, as many as fit in about 220 characters. One
 * that is longer than that alone is cut at a word.
 */
export function excerptOf(text: string, most = 220): string {
  const said = inLine(text)
  if (said.length <= most) return said
  const ends = [...said.slice(0, most + 1).matchAll(/[.!?][)”’"']?(?=\s)/g)]
  const last = ends.at(-1)
  if (last) return said.slice(0, last.index + last[0].length)
  return `${said.slice(0, said.lastIndexOf(' ', most)).replace(/[,;:]$/, '')}…`
}
