/**
 * The browser half of the reference lists' tools: what the page script needs, with no
 * SRD data imported, so the list pages ship no dataset. `listTools` builds the rest.
 */

/** One chip group: rows match a group when they carry any of its pressed values. */
export type Facet = { key: string; label: string; values: { value: string; label: string }[] }

/** A row's filter tokens, `key:value`, space-separated in its `data-f`. */
export type Tokens = string[]

/** Pressed chips by group key. */
export type Active = Map<string, Set<string>>

/** A row shows when, for every group with a chip pressed, it carries one of those values. */
export function matches(tokens: Tokens, active: Active): boolean {
  for (const [key, values] of active) {
    if (values.size === 0) continue
    if (!tokens.some(t => t.startsWith(`${key}:`) && values.has(t.slice(key.length + 1)))) {
      return false
    }
  }
  return true
}

/** A list's filter, as its address keeps it: `?q=bow&tier=2&tier=3`. */
export type FilterState = { q: string; active: Active }

/** Read a filter from an address. Only the page's own chips count: anything else is ignored. */
export function readFilter(search: string, chips: ReadonlyMap<string, Set<string>>): FilterState {
  const params = new URLSearchParams(search)
  const active: Active = new Map()
  for (const [key, values] of chips) {
    const on = params.getAll(key).filter(v => values.has(v))
    if (on.length) active.set(key, new Set(on))
  }
  return { q: params.get('q') ?? '', active }
}

/** The address's query with this filter in it, and whatever else it held (`view`) kept. */
export function writeFilter(search: string, keys: Iterable<string>, state: FilterState): string {
  const params = new URLSearchParams(search)
  params.delete('q')
  for (const key of keys) params.delete(key)
  if (state.q.trim()) params.set('q', state.q.trim())
  for (const [key, values] of state.active) for (const v of values) params.append(key, v)
  const out = params.toString()
  return out && `?${out}`
}

/** Text as the filter compares it: one case, straight apostrophes, no hyphens, single spaces. */
export const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[-\u2010\u2011\s]+/g, ' ')
    .trim()

/** Words that say which chip is meant, and the chip: none for the list's own name. */
export type Phrases = ReadonlyMap<string, readonly string[]>

/** "Weapons" to "Weapon", "Ancestries" to "Ancestry", "Classes" to "Class". */
export const singular = (name: string) =>
  name
    .replace(/ies$/, 'y')
    .replace(/sses$/, 'ss')
    .replace(/(?<!s)s$/, '')

/**
 * What the chips are called, as someone would type it: "magic", "magic damage", "tier 2". And a
 * feature that entries share (`feature:quick`), which has no chip: "quick feature".
 */
export function phrasesOf(
  facets: readonly Facet[],
  own: readonly string[] = [],
  features: Iterable<string> = []
): Phrases {
  const out = new Map<string, string[]>()
  for (const slug of features) out.set(`${slug.replaceAll('-', ' ')} feature`, [`feature:${slug}`])
  for (const name of own) out.set(plain(name), [])
  for (const { key, label, values } of facets) {
    const field = plain(label)
    for (const { value, label: name } of values) {
      const said = plain(name)
      // A number alone is not a tier: "10" is as likely a die.
      const ways = [`${field} ${said}`, ...(/^\d+$/.test(said) ? [] : [said, `${said} ${field}`])]
      for (const way of ways) out.set(way, [...(out.get(way) ?? []), `${key}:${value}`])
    }
  }
  return out
}

/** What was typed, read once: the words as they are, and the chips and words they come apart into. */
export type Query = { whole: string; active: Active; words: string[] }

/** Words that join others and ask for nothing. */
const JOINS = new Set(['a', 'an', 'and', 'for', 'of', 'or', 'the', 'with'])

export function readQuery(typed: string, phrases: Phrases): Query {
  const whole = plain(typed)
  const active: Active = new Map()
  const words: string[] = []
  const all = whole.split(/[\s,]+/).filter(Boolean)
  const longest = Math.max(1, ...[...phrases.keys()].map(p => p.split(' ').length))
  for (let i = 0; i < all.length; ) {
    let took = 0
    for (let n = Math.min(longest, all.length - i); n > 0 && !took; n--) {
      const tokens = phrases.get(all.slice(i, i + n).join(' '))
      if (!tokens) continue
      took = n
      for (const token of tokens) {
        const at = token.indexOf(':')
        const key = token.slice(0, at)
        active.set(key, (active.get(key) ?? new Set()).add(token.slice(at + 1)))
      }
    }
    const word = all[i] ?? ''
    if (!took && !JOINS.has(word)) words.push(word)
    i += took || 1
  }
  return { whole, active, words }
}

/** Whether a row's text has a word that starts so; a number is a whole word ("1" is not "10"). */
const hasWord = (text: string, word: string) =>
  /^\d+$/.test(word)
    ? new RegExp(`(?<![\\w+])${word}(?!\\w)`).test(text)
    : ` ${text.replace(/[^\p{L}\p{N}'+]+/gu, ' ')}`.includes(` ${word}`)

/**
 * Whether a row is what was typed: its text holds the words together ("long bow" is Longbow too), or
 * it is of every chip they name and has each word left over.
 */
export function holds(text: string, name: string, tokens: Tokens, query: Query): boolean {
  const { whole, active, words } = query
  if (!whole || text.includes(whole)) return true
  if (plain(name).replaceAll(' ', '').includes(whole.replaceAll(' ', ''))) return true
  return (
    (active.size > 0 || words.length > 0) &&
    matches(tokens, active) &&
    words.every(word => hasWord(text, word))
  )
}

/** Where the last filter of a list is kept for the visit, so its breadcrumb goes back to it. */
export const filterKey = (path: string) =>
  `duality.filter.${path.split('/').filter(Boolean).at(-1)}`
