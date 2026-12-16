/**
 * Whether this page runs in the Discord Activity's frame, and where a pressed
 * link goes there. Discord serves the frame from `<client id>.discordsays.com`,
 * whose proxy reaches this site by the portal's URL Mappings (`./mappings.ts`).
 * The Activity is the Campaigns app: a link inside it moves the app, anything
 * else (the reference, the Builder, another site) opens in the player's
 * browser, outside Discord, since loading a page would end the Activity.
 */

import type { ActivityLinkTarget } from 'kithtown/worker/activity/browser'
import { activityLinkTarget as kitLinkTarget } from 'kithtown/worker/activity/browser'
import { appBase } from '../../lib/router'

export { inActivityFrame, launchOf } from 'kithtown/worker/activity/browser'

/** The site's own address, where a link leaving the frame opens. */
export const SITE_ORIGIN = 'https://duality.town'

/** Where a pressed link goes in the Activity: a Campaigns route, or a page outside. */
export function activityLinkTarget(href: string, frameOrigin: string): ActivityLinkTarget | null {
  return kitLinkTarget(href, frameOrigin, SITE_ORIGIN, (path) => appBase(path) === '/campaigns/')
}
