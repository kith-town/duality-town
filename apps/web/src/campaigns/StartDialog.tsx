/**
 * "Link to Kith.town", before a new campaign (docs/adr/006-kith-managed-tables.md):
 * the kit's dialog, the same on every game site. Linked already, it asks only
 * which campaign; while Kith.town isn't answering, it says to wait.
 */
import { LinkDialog } from 'kithtown/kith/ui/react/link-dialog'
import type { Starting } from './useStartCampaign'

/** What each side keeps, in this game's words. */
export const LINK_TERMS = {
  site: 'Duality.town',
  keeps: 'Your account, your characters, and the Fear, countdowns and encounters you run.',
  returns: 'characters go back to their owners'
}

export function StartDialog({ starting }: { starting: Starting }) {
  return (
    <LinkDialog
      className="link-dialog"
      open={starting.open}
      {...LINK_TERMS}
      signedOut={starting.signedOut}
      linked={starting.start.linked}
      away={starting.start.away}
      tables={starting.start.tables}
      busy={starting.busy}
      error={starting.error ?? undefined}
      onStLink={event => starting.choose(event.detail)}
      onStRetry={starting.retry}
      onStCancel={starting.cancel}
    />
  )
}
