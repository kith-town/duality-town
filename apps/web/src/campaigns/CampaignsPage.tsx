/**
 * The Campaigns page's island: the app, or, when Discord launched this page
 * as its Activity (`./activity/`), the app inside the Activity.
 */

import { ActivityRoot } from './activity/ActivityRoot'
import { activityLaunch, inActivityFrame } from './activity/frame'
import CampaignsApp from './CampaignsApp'

// Discord's launch is kept for a reload inside its frame, which puts it back
// on the address for the SDK to read (`./activity/frame.ts`).
if (typeof window !== 'undefined')
  activityLaunch(window.location, frameStorage(), (url) =>
    window.history.replaceState(null, '', url),
  )
// Discord's frame is always the Activity, even with its launch lost (storage
// blocked): then the Activity says to open it again, never the site's own page.
const framed = typeof window !== 'undefined' && inActivityFrame(window.location.hostname)
if (typeof document !== 'undefined') {
  // The Worker marks any launch-shaped visit; outside Discord's frame the site is itself again.
  if (framed) document.documentElement.dataset.activity = ''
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
  if (!framed) return <CampaignsApp />
  return (
    <ActivityRoot>
      <CampaignsApp />
    </ActivityRoot>
  )
}
