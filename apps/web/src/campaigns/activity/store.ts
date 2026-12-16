/**
 * The Discord Activity as the Campaigns app sees it (the kit's store): who
 * signed in, who else is in it, and the one way out of the frame. `null` on
 * the site. A module store, so the shell and the boot read the same one.
 */

import type { ActivityState } from 'kithtown/worker/activity/browser'
import { createActivityStore } from 'kithtown/worker/activity/browser'
import { useSyncExternalStore } from 'react'

export type { ActivityState }

export const activityStore = createActivityStore()

export function useActivity(): ActivityState | null {
  return useSyncExternalStore(activityStore.subscribe, activityStore.get, activityStore.get)
}
