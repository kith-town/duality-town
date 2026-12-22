/**
 * The GM's campaigns hidden with their Kith.town campaign (`src/server/kithAway.ts`)
 * as this browser last read them, so they stay hidden until the next read, if it
 * fails, and after a session lapses. One goes as its campaign leaves the browser.
 */

const KEY = 'duality.campaigns.away'

export function keptAway(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(kept) ? kept.filter(id => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function keepAway(away: string[]): void {
  try {
    if (away.length) localStorage.setItem(KEY, JSON.stringify(away))
    else localStorage.removeItem(KEY)
  } catch {
    // Not kept: they are hidden once the tables are read.
  }
}

export function forgetAway(id: string): void {
  const kept = keptAway()
  if (kept.includes(id)) keepAway(kept.filter(x => x !== id))
}
