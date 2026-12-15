import { matchSearchTokens, scoreSearchMatch, searchNameWords, tokenizeSearchQuery } from 'kithtown'

/** The kit's lowest name tier (a name the query starts): under it a hit is inside a word. */
const NAME_TIER = 50

/** The kit's exact-name tiers (the name itself, or its key words): always first. */
const EXACT_NAME = 95

/** A row of `/search.json`: what the ⌘K search can find. */
export type SearchRow = readonly [name: string, section: string, url: string]

/** A row read once for matching: what every keystroke would otherwise redo. */
export interface SearchEntry {
  readonly row: SearchRow
  readonly nameText: string
  readonly nameWords: readonly string[]
  readonly haystack: string
}

/** Read the rows once, when `/search.json` loads. */
export function prepareSearchRows(rows: readonly SearchRow[]): SearchEntry[] {
  return rows.map((row) => {
    const nameText = row[0].toLowerCase()
    const nameWords = searchNameWords(nameText)
    // One haystack as the kit asks: words split by single spaces, one in front.
    // Never the squashed name: "armr" is not in "charm relic". The kit spells a
    // squashed query ("barebones") against the name's words itself.
    const haystack = ` ${nameWords.join(' ')}`
    return { row, nameText, nameWords, haystack }
  })
}

/**
 * The rows a query finds, best first, on the kit's search ranking (the one
 * every kit site shares): word forms, one-slip typos and filler words.
 * Rows carry names only, so a name is all a query can land on.
 */
export function rankSearchRows(
  entries: readonly SearchEntry[],
  query: string,
  limit = 30,
): SearchRow[] {
  const parsed = tokenizeSearchQuery(query)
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
    row: SearchRow
    usedTypo: boolean
    typed: number
    wordStarts: boolean
  }[] = []
  for (const { row, nameText, nameWords, haystack } of entries) {
    const { matches, usedTypo } = matchSearchTokens(parsed.tokens, nameWords, (token) =>
      haystack.includes(token),
    )
    if (!matches) continue
    const score = scoreSearchMatch({ ...parsed, nameText, usedTypo })
    // Every token starts one of the name's words: spelled, not just found inside one.
    const wordStarts = parsed.tokens.every((token) => haystack.includes(` ${token}`))
    hits.push({ score, row, usedTypo, typed: asTyped(haystack), wordStarts })
  }
  // A slip is forgiven only when no name was spelled right: "bard" is Bard, not
  // Bare Bones too. A spelled hit inside a word ("arm" in "charm") hides no slip.
  const spelled = hits.some((hit) => !hit.usedTypo && (hit.score >= NAME_TIER || hit.wordStarts))
  return hits
    .filter((hit) => !(spelled && hit.usedTypo))
    .sort(
      (a, b) =>
        Number(b.score >= EXACT_NAME) - Number(a.score >= EXACT_NAME) ||
        b.typed - a.typed ||
        b.score - a.score ||
        a.row[0].localeCompare(b.row[0]),
    )
    .slice(0, limit)
    .map((hit) => hit.row)
}
