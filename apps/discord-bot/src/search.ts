import { matchSearchTokens, scoreSearchMatch, searchNameWords, tokenizeSearchQuery } from 'kithtown'

// Duality Town's one search ranking, on the kit's (the one every kit site
// shares: word forms, one-slip typos and filler words), for anything with a
// name: the site's ⌘K rows and the bot's `/duality lookup` both rank with it.

/** The kit's lowest name tier (a name the query starts): under it a hit is inside a word. */
const NAME_TIER = 50

/** The kit's exact-name tiers (the name itself, or its key words): always first. */
const EXACT_NAME = 95

/** Accents folded away, so a plain keyboard finds "Möbius Orb" as "mobius orb". */
const fold = (text: string): string => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')

/** An item read once for matching: what every query would otherwise redo. */
export interface Searchable<T> {
  readonly item: T
  readonly name: string
  readonly nameText: string
  readonly nameWords: readonly string[]
  readonly haystack: string
}

/** Read the items once, by name. */
export function prepareSearch<T>(
  items: readonly T[],
  nameOf: (item: T) => string
): Searchable<T>[] {
  return items.map(item => {
    const name = nameOf(item)
    const nameText = fold(name).toLowerCase()
    const nameWords = searchNameWords(nameText)
    // One haystack as the kit asks: words split by single spaces, one in front.
    // Never the squashed name: "armr" is not in "charm relic". The kit spells a
    // squashed query ("barebones") against the name's words itself.
    const haystack = ` ${nameWords.join(' ')}`
    return { item, name, nameText, nameWords, haystack }
  })
}

/**
 * The items a query finds, best first. A name is all a query can land on.
 * `typos: false` finds only names spelled as typed: for taking a typed word as
 * a pick, where a forgiven slip would answer with something else.
 */
export function rankSearch<T>(
  entries: readonly Searchable<T>[],
  query: string,
  limit = 30,
  typos = true
): T[] {
  // A word left half-typed ("Chicken-") reads as the word: the kit would take
  // the dangling dash for a slip. Only dashes: the kit reads a "?" itself.
  const parsed = tokenizeSearchQuery(
    // Each run of dashes is matched once, whatever follows, so a long one costs no more.
    fold(query).replace(/[-\u2010-\u2015]+(\S)?/gu, (run, next?: string) => (next ? run : ''))
  )
  if (!parsed) return []
  // A query the kit cut ("the ba" read as "ba") still means what was typed:
  // a name holding the typed words ("The Basics") leads one holding the rest.
  // Word starts only: "a bolt" is not in "mana bolt". Never over an exact name.
  const typed =
    parsed.rawQuery === undefined ? '' : ` ${searchNameWords(parsed.rawQuery).join(' ')}`
  const asTyped = (haystack: string): number =>
    typed.trim() === '' ? 0 : haystack.startsWith(typed) ? 2 : haystack.includes(typed) ? 1 : 0
  const hits: {
    score: number
    entry: Searchable<T>
    usedTypo: boolean
    typed: number
    wordStarts: boolean
  }[] = []
  for (const entry of entries) {
    const { nameText, nameWords, haystack } = entry
    const { matches, usedTypo } = matchSearchTokens(parsed.tokens, nameWords, token =>
      haystack.includes(token)
    )
    if (!matches) continue
    const score = scoreSearchMatch({ ...parsed, nameText, usedTypo })
    // Every token starts one of the name's words: spelled, not just found inside one.
    const wordStarts = parsed.tokens.every(token => haystack.includes(` ${token}`))
    hits.push({ score, entry, usedTypo, typed: asTyped(haystack), wordStarts })
  }
  // A slip is forgiven only when no name was spelled right: "bard" is Bard, not
  // Bare Bones too. A spelled hit inside a word ("arm" in "charm") hides no slip.
  const spelled = hits.some(hit => !hit.usedTypo && (hit.score >= NAME_TIER || hit.wordStarts))
  return hits
    .filter(hit => !(hit.usedTypo && (spelled || !typos)))
    .sort(
      (a, b) =>
        Number(b.score >= EXACT_NAME) - Number(a.score >= EXACT_NAME) ||
        b.typed - a.typed ||
        b.score - a.score ||
        // A whole word ("Wall Walk") over a hit inside one ("Hive Walker"),
        // then the plainer name ("Combat Wheelchair" over "Advanced …").
        Number(b.wordStarts) - Number(a.wordStarts) ||
        a.entry.name.length - b.entry.name.length ||
        a.entry.name.localeCompare(b.entry.name)
    )
    .slice(0, limit)
    .map(hit => hit.entry.item)
}
