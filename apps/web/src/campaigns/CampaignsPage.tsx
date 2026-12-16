/**
 * The Campaigns page's island: the app, or, when Discord launched this page
 * as its Activity (`./activity/`), the app inside the Activity.
 */

import { ActivityRoot } from './activity/ActivityRoot'
import { activityLaunch } from './activity/frame'
import CampaignsApp from './CampaignsApp'

// Read once, before the address moves to the app's list. A reload inside
// Discord's frame is the Activity too, and is marked as the Worker marks a launch.
const launch =
  typeof window === 'undefined'
    ? null
    : activityLaunch(window.location, frameStorage(), (url) =>
        window.history.replaceState(null, '', url),
      )
if (typeof document !== 'undefined') {
  // The Worker marks any launch-shaped visit; outside Discord's frame the site is itself again.
  if (launch !== null) document.documentElement.dataset.activity = ''
  else delete document.documentElement.dataset.activity
}

/** The frame's session storage, or none where the browser blocks it (a reload then starts over). */
function frameStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  try {
    const storage = window.sessionStorage
    return {
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        try {
          storage.setItem(key, value)
        } catch {}
      },
    }
  } catch {
    return { getItem: () => null, setItem: () => undefined }
  }
}

export default function CampaignsPage() {
  if (launch === null) return <CampaignsApp />
  return (
    <ActivityRoot>
      <CampaignsApp />
    </ActivityRoot>
  )
}
