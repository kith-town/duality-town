/**
 * Sign out, for every control that offers it: the kit's `signOutHere` over the
 * characters and campaigns this browser keeps. Work the account does not have
 * is sent, or the player is asked; then the session ends and the copies go.
 * Kith.town and its other sites stay signed in (Jrvs, Dec 23).
 * Loaded on the press (`SignIn.astro`): the reference pages ship none of it.
 */
import { signOutHere } from 'kithtown/ui/sign-out'
import { dismissToast, toast } from 'kithtown/ui/toaster'
import { characterSync } from '../builder/sync'
import { campaignSync } from '../campaigns/sync'
import { endSession, sessionState } from './auth/session'
import { dropFeedbackDraft } from './feedbackDraft'

/** Another account's copy, left by a session that lapsed, goes once this one is signed in. */
export const dropAnothers = () =>
  Promise.all([characterSync.dropAnothers(), campaignSync.dropAnothers()])

export async function signOut(): Promise<void> {
  try {
    const answer = await signOutHere({
      kept: [characterSync.kept, campaignSync.kept],
      end: endSession
    })
    if (answer !== 'signed-out') return
    dropFeedbackDraft()
    // An earlier try's notice is no longer so.
    dismissToast('sign-out')
  } catch {
    toast(
      sessionState().status === 'signedIn'
        ? 'That didn’t sign you out, and nothing was removed. Try again in a moment.'
        : 'You are signed out, but your work could not be removed from this browser. Clear this site’s data in your browser to remove it.',
      // Kept until it is closed.
      { id: 'sign-out', duration: 0, tone: 'warning' }
    )
  }
}
