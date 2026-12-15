/**
 * An SRD entry's Discord Component Embed: the card Discord draws when an
 * entry's link on duality.town is pasted. It is the bot's `/duality lookup`
 * card (`entryCard`), shed to the embed's 3,000 bytes by cutting its SRD body
 * line by line (never its title, source or link), and written by the kit's serialiser
 * (`kithtown/bot/components`), so the pasted link and the lookup read the same.
 */
import type { CollectionName } from 'daggerheart-reference'
import { componentEmbedJson, fitsComponentEmbed } from 'kithtown/bot/components'
import { type Card, container } from './components'
import { entryCard } from './reference'

/**
 * The card with its SRD body (the text after the first separator) one line
 * shorter, ending on "…": cut on whole lines, so no bold or link is left open.
 * With one line left the body and its separator go; `null` once there is no body.
 */
function shorten(card: Card): Card | null {
  const at = card.blocks.findIndex((b) => b.kind === 'separator')
  const body = card.blocks[at + 1]
  // A body sits between two separators; with none, the first separator leads to the source.
  if (at < 0 || body?.kind !== 'text' || card.blocks[at + 2]?.kind !== 'separator') return null
  const lines = body.content.split('\n')
  // Drop the "…" a previous pass added, then the last real line, and any blank ones before it.
  if (lines.at(-1) === '…') lines.pop()
  lines.pop()
  while (lines.length > 0 && lines.at(-1)?.trim() === '') lines.pop()
  const blocks = [...card.blocks]
  if (lines.length === 0) blocks.splice(at, 2)
  else blocks[at + 1] = { kind: 'text', content: [...lines, '…'].join('\n') }
  return { ...card, blocks }
}

/** The entry's Component Embed JSON, or `undefined` for an unknown entry or one that can't fit. */
export function entryEmbed(collection: CollectionName, slug: string): string | undefined {
  let card = entryCard({ collection, slug, name: '' })
  while (card) {
    if (fitsComponentEmbed(container(card))) return componentEmbedJson(container(card))
    card = shorten(card)
  }
  return undefined
}
