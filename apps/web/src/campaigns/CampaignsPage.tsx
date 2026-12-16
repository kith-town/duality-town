/**
 * The Campaigns page's island: the app, or, when Discord launched this page
 * as its Activity (`./activity/`), the app inside the Activity.
 */

import { ActivityRoot } from './activity/ActivityRoot'
import { launchOf } from './activity/frame'
import CampaignsApp from './CampaignsApp'

// Read once, before the address moves to the app's list.
const activityLaunch = typeof window === 'undefined' ? null : launchOf(window.location.search)

export default function CampaignsPage() {
  if (activityLaunch === null) return <CampaignsApp />
  return (
    <ActivityRoot>
      <CampaignsApp />
    </ActivityRoot>
  )
}
