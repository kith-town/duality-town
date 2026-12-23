/**
 * "Look up in the SRD": the SRD entries a message names, as the book
 * capitalises them, found by the Kith Framework (`kithtown/bot`'s
 * `createTermFinder`). A name matches whole words, case and all, so "a close
 * call" finds nothing while "Close" or "Bard" does; at each word the longest
 * name starting there wins over the shorter names inside it ("Book of Ava"
 * over "Ava"), and a name's own punctuation ("Sword of Light & Flame") is part
 * of it.
 */
import { createTermFinder } from 'kithtown/bot'
import { ACCENT, type Card, title } from './components'
import { encode } from './customId'
import { type Entry, entries, keyOf, metaOf, urlOf } from './reference'

/** Names shorter than this are too common to mean an entry on their own. */
const MIN_LENGTH = 4
const MAX_TERMS = 10
/** The most words in one SRD name (a test holds every name to it). */
export const MAX_WORDS = 6

const find = createTermFinder(
  () =>
    entries()
      .filter(e => e.name.length >= MIN_LENGTH && e.collection !== 'rules')
      .map(e => ({ name: e.name, value: e })),
  { max: MAX_TERMS, minLength: MIN_LENGTH, maxWords: MAX_WORDS, matchCase: 'always' }
)

/** The entries the message names, in the order it names them. */
export function findTerms(text: string): Entry[] {
  return find(text).map(t => t.value)
}

/** The message menu's answer: every SRD entry the message names, each with a way to post it. */
export function termsCard(text: string, author: string | null): Card {
  const whose = author ? `${author}’s message` : 'that message'
  const terms = findTerms(text)
  if (terms.length === 0)
    return {
      accent: ACCENT.error,
      blocks: [
        {
          kind: 'text',
          content: `${title('Nothing to look up', [`In ${whose}`])}\nNo SRD name in it, as the book capitalises one. Try \`/duality lookup\`.`
        }
      ]
    }
  const count = `${terms.length}${terms.length === MAX_TERMS ? '+' : ''}`
  return {
    accent: ACCENT.plum,
    blocks: [
      {
        kind: 'text',
        content: title(`Found in ${whose}`, [
          `${count} SRD ${terms.length === 1 ? 'entry' : 'entries'}`
        ])
      },
      { kind: 'separator' },
      ...terms.map(e => ({
        kind: 'section' as const,
        content: `**[${e.name}](${urlOf(e)})**\n-# ${metaOf(e)}`,
        button: { label: 'Post', customId: encode({ action: 'show', key: keyOf(e) }) }
      }))
    ]
  }
}
