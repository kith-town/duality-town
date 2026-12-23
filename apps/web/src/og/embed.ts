/**
 * Embeddable cards: any SRD entry's card (components/SrdCard.astro) on its own page at
 * `/embed/<collection>/<slug>/`,
 * for an iframe on someone else's site, with an oEmbed file beside it so blogs and wikis that
 * speak oEmbed can embed a pasted link. Every embed carries the compatibility line and the
 * DPCGL attribution, and links back to its page.
 */
import type { CollectionName, Entity } from 'daggerheart-reference'
import { SITE_ORIGIN } from '../lib/site'

export const SITE: string = SITE_ORIGIN

/** Every reference collection: each entry has a card. The compare dialog reads them too. */
export const EMBEDDABLE = [
  'classes',
  'subclasses',
  'ancestries',
  'communities',
  'transformations',
  'beastforms',
  'domains',
  'domain-cards',
  'weapons',
  'armor',
  'items',
  'consumables',
  'adversaries',
  'environments'
] as const
export type Embeddable = (typeof EMBEDDABLE)[number]

export const isEmbeddable = (c: CollectionName): c is Embeddable =>
  (EMBEDDABLE as readonly string[]).includes(c)

export const embedPath = (c: Embeddable, slug: string) => `/embed/${c}/${slug}/`
export const oembedPath = (c: Embeddable, slug: string) => `/embed/${c}/${slug}/oembed.json`

/**
 * The iframe's starting size, before `/embed.js` fits its height to the content. A card's height
 * follows its text, so it is estimated from the length (fitted to the built pages, erring tall: a
 * short frame scrolls, a tall one only leaves space). A domain card is narrow.
 */
export function embedSize(
  c: Embeddable,
  entity: Entity<Embeddable>
): { width: number; height: number } {
  const chars = JSON.stringify(entity).length
  return c === 'domain-cards'
    ? { width: 340, height: Math.round(220 + chars * 0.6) }
    : { width: 560, height: Math.min(2400, Math.round(400 + chars * 0.45)) }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/** The HTML to paste: the iframe, and the script that fits its height. */
export function embedSnippet(c: Embeddable, entity: Entity<Embeddable>): string {
  const { width, height } = embedSize(c, entity)
  return (
    `<iframe src="${SITE}${embedPath(c, entity.slug)}" title="${esc(entity.name)} on Duality.town" ` +
    `width="${width}" height="${height}" style="border:0;max-width:100%" loading="lazy"></iframe>` +
    `<script async src="${SITE}/embed.js"></script>`
  )
}
