/**
 * The character and the campaign opened last in this browser, for the home page to lead back to
 * (`pages/index.astro`). Kept in the words it shows, so it draws before any app code has loaded.
 */
export type Last = { id: string; name: string; line: string; href: string }

export const LAST = {
  character: 'duality.last.character',
  campaign: 'duality.last.campaign'
} as const
export type LastKind = keyof typeof LAST

export function lastOpened(kind: LastKind): Last | null {
  try {
    return JSON.parse(localStorage.getItem(LAST[kind]) ?? 'null') as Last | null
  } catch {
    return null
  }
}

export function keepLast(kind: LastKind, last: Last): void {
  try {
    const next = JSON.stringify(last)
    if (localStorage.getItem(LAST[kind]) !== next) localStorage.setItem(LAST[kind], next)
  } catch {
    // Storage is full or blocked: the home page greets them as anyone.
  }
}

/** Forget it unless it is still theirs to open. */
export function pruneLast(kind: LastKind, stays: (last: Last) => boolean): void {
  const last = lastOpened(kind)
  if (!last || stays(last)) return
  try {
    localStorage.removeItem(LAST[kind])
    window.dispatchEvent(new Event('duality:last')) // the home page, if it is open, draws again
  } catch {
    // Storage is blocked: nothing was kept.
  }
}

/** A campaign played in, not run: its page is read from the account, so only a signed-in player has it. */
export const isPlayed = (last: Last): boolean => last.href.startsWith('/campaigns/t/')
