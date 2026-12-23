/**
 * The notice of a sign-in that did not finish, or could not start with Kith.town
 * away: said once, on the page it came back to, and its mark (`SIGN_IN_FAILED`,
 * `SIGN_IN_AWAY`) taken away, so a reload says
 * nothing. Loaded only by a page that carries the mark (`Base.astro`).
 */
import { toast } from 'kithtown/ui/toaster'
import { SIGN_IN_AWAY, SIGN_IN_FAILED } from './paths'

/** How long the notice stays: it arrives with the page, not under a press. */
export const NOTICE_MS = 8000

const SAID = {
  [SIGN_IN_FAILED]: 'Sign-in did not finish. Try again.',
  [SIGN_IN_AWAY]:
    'Kith.town isn’t answering just now, so you can’t sign in. Everything else here still works. Try again soon.'
}

export function saySignInFailed(): void {
  const marks = document.cookie.split('; ')
  const said = Object.entries(SAID).find(([mark]) => marks.includes(mark))?.[1]
  if (said === undefined) return
  // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not in every browser
  document.cookie = `${SIGN_IN_FAILED.split('=')[0]}=; Path=/; Max-Age=0`
  toast(said, { tone: 'danger', duration: NOTICE_MS })
}
