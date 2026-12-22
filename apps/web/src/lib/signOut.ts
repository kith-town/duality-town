/**
 * Sign out, for every control that offers it: the kit's `signOutHere` over the
 * characters and campaigns this browser keeps. Work the account does not have
 * is sent, or the player is asked; then the session ends and the copies go, and
 * Kith.town's own session after them.
 * Loaded on the press (`SignIn.astro`): the reference pages ship none of it.
 */
import { signOutHere } from 'kithtown/ui/sign-out'
import { toast } from 'kithtown/ui/toaster'
import { characterSync } from '../builder/sync'
import { campaignSync } from '../campaigns/sync'
import { endSession, leavingKith, sessionState } from './auth/session'
import { dropFeedbackDraft } from './feedbackDraft'

/** Another account's copy, left by a session that lapsed, goes once this one is signed in. */
export const dropAnothers = () =>
  Promise.all([characterSync.dropAnothers(), campaignSync.dropAnothers()])

/** One notice at a time, each in the last one's place, kept until it is closed. */
const NOTICE = { id: 'sign-out', duration: 0 }

export async function signOut(): Promise<void> {
  const leaveKith = leavingKith()
  try {
    const answer = await signOutHere({
      kept: [characterSync.kept, campaignSync.kept],
      end: endSession
    })
    if (answer !== 'signed-out') return
    dropFeedbackDraft()
    // The page takes no input until it goes: this says why.
    const said = toast('You are signed out here. Signing you out of Kith.town too…', {
      ...NOTICE
    })
    const left = await leaveKith()
    said()
    if (left === 'away')
      toast(
        'You are signed out here, but Kith.town can’t be reached, so you may still be signed in there. Sign out on kith.town too if others use this browser.',
        { ...NOTICE, tone: 'warning' }
      )
  } catch {
    toast(
      sessionState().status === 'signedIn'
        ? 'That didn’t sign you out, and nothing was removed. Try again in a moment.'
        : 'You are signed out, but your work could not be removed from this browser. Clear this site’s data in your browser to remove it, and sign out on kith.town too.',
      { ...NOTICE, tone: 'warning' }
    )
  }
}
