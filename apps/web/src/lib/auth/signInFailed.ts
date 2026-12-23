/**
 * The notice of a sign-in that did not finish: said once, on the page it came
 * back to, and its mark (`SIGN_IN_FAILED`) taken away, so a reload says
 * nothing. Loaded only by a page that carries the mark (`Base.astro`).
 */
import { toast } from 'kithtown/ui/toaster'
import { SIGN_IN_FAILED } from './paths'

/** How long the notice stays: it arrives with the page, not under a press. */
export const NOTICE_MS = 8000

export function saySignInFailed(): void {
  if (!document.cookie.split('; ').includes(SIGN_IN_FAILED)) return
  // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not in every browser
  document.cookie = `${SIGN_IN_FAILED.split('=')[0]}=; Path=/; Max-Age=0`
  toast('Sign-in did not finish. Try again.', { tone: 'danger', duration: NOTICE_MS })
}
