/**
 * Whether this page runs in the Discord Activity's frame, and where a pressed
 * link goes there. Discord serves the frame from `<client id>.discordsays.com`,
 * whose proxy reaches this site by the portal's URL Mappings (`./mappings.ts`).
 * The Activity is the Campaigns app: a link inside it moves the app, anything
 * else (the reference, the Builder, another site) opens in the player's
 * browser, outside Discord, since loading a page would end the Activity.
 */

import type { ActivityLaunch, ActivityLinkTarget } from 'kithtown/worker/activity/browser'
import {
  inActivityFrame,
  activityLinkTarget as kitLinkTarget,
  launchOf,
} from 'kithtown/worker/activity/browser'
import { appBase } from '../../lib/router'

export { inActivityFrame, launchOf }

/** Where the frame keeps its launch, for a reload inside Discord. */
const LAUNCH_KEY = 'dt.activity.launch'

/**
 * Discord's launch of this page as the Activity, or `null` on the site. The
 * app moves the address off the launch once signed in, so a reload inside
 * Discord's frame reads the launch the frame kept (`sessionStorage`, one per
 * frame) and puts it back on the address, where the SDK reads it.
 */
export function activityLaunch(
  location: Pick<Location, 'hostname' | 'pathname' | 'search' | 'hash'>,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  replace: (url: string) => void,
): ActivityLaunch | null {
  // Only Discord's frame is the Activity: the same query on the site is a link someone shared.
  if (!inActivityFrame(location.hostname)) return null
  const launch = launchOf(location.search)
  if (launch !== null) {
    storage.setItem(LAUNCH_KEY, location.search)
    return launch
  }
  const kept = storage.getItem(LAUNCH_KEY)
  const again = kept === null ? null : launchOf(kept)
  if (again !== null && kept !== null) replace(`${location.pathname}${kept}${location.hash}`)
  return again
}

/** The site's own address, where a link leaving the frame opens. */
export const SITE_ORIGIN = 'https://duality.town'

/** Where a pressed link goes in the Activity: a Campaigns route, or a page outside. */
export function activityLinkTarget(href: string, frameOrigin: string): ActivityLinkTarget | null {
  return kitLinkTarget(href, frameOrigin, SITE_ORIGIN, (path) => appBase(path) === '/campaigns/')
}
