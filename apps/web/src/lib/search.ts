import { prepareSearch, rankSearch, type Searchable } from 'discord-bot/search'

/** A row of `/search.json`: what the ⌘K search can find. */
export type SearchRow = readonly [name: string, section: string, url: string]

/** A row read once for matching: what every keystroke would otherwise redo. */
export type SearchEntry = Searchable<SearchRow>

/** Read the rows once, when `/search.json` loads. */
export function prepareSearchRows(rows: readonly SearchRow[]): SearchEntry[] {
  return prepareSearch(rows, (row) => row[0])
}

/** The rows a query finds, best first, on the site's one ranking (`discord-bot/search`). */
export function rankSearchRows(
  entries: readonly SearchEntry[],
  query: string,
  limit = 30,
): SearchRow[] {
  return rankSearch(entries, query, limit)
}
