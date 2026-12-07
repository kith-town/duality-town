/**
 * "Look up in the SRD": the SRD entries a message names, as the book
 * capitalises them. A name matches whole words, case and all, so "a close call"
 * finds nothing while "Close" or "Bard" does; longer names win over the
 * shorter names inside them ("Book of Ava" over "Ava").
 */
import { type Entry, entries } from './reference'

/** Names too short or too common to mean an entry on their own. */
const MIN_LENGTH = 4
export const MAX_TERMS = 10

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const plain = (s: string) => s.replace(/[’]/g, "'")

let byLength: [Entry, RegExp][] | null = null

/** Every name worth finding, longest first, each with its whole-word pattern. */
function candidates(): [Entry, RegExp][] {
  if (!byLength)
    byLength = entries()
      .filter((e) => e.name.length >= MIN_LENGTH && e.collection !== 'rules')
      .sort((a, b) => b.name.length - a.name.length)
      .map((e) => [
        e,
        new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(plain(e.name))}(?![\\p{L}\\p{N}])`, 'u'),
      ])
  return byLength
}

export function findTerms(text: string): Entry[] {
  let rest = plain(text)
  const found: Entry[] = []
  const seen = new Set<string>()
  for (const [e, re] of candidates()) {
    if (found.length >= MAX_TERMS) break
    const m = re.exec(rest)
    if (!m || seen.has(e.name)) continue
    seen.add(e.name)
    found.push(e)
    // Blank the match so a shorter name inside it doesn't match again.
    rest = rest.slice(0, m.index) + ' '.repeat(m[0].length) + rest.slice(m.index + m[0].length)
  }
  // In the order the message names them.
  const at = (e: Entry) => plain(text).indexOf(plain(e.name))
  return found.sort((a, b) => at(a) - at(b))
}
