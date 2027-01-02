/**
 * Over a player's own finished character, while they are in no campaign: start one, open an invite
 * link, or "I play solo", which stops the asking (the kit's `<st-next-step>`, the same on every site).
 */
import { NextStep as Ways } from 'kithtown/kith/ui/react/next-step'
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { href, useCampaigns } from '../campaigns/store'
import { useSyncStatus } from '../campaigns/sync'
import { sessionState, subscribeSession } from '../lib/auth/session'
import { hasAnswered } from '../lib/savedList'
import { useTables } from '../table/tables'

export function NextStep() {
  const { status } = useSyncExternalStore(subscribeSession, sessionState)
  const { places, away } = useTables()
  const campaigns = useCampaigns()
  const synced = hasAnswered(useSyncStatus())
  const ways = useRef<HTMLElement & { solo?: boolean }>(null)
  // The element keeps who plays solo. It draws nothing for them, and takes no room here.
  const [solo, setSolo] = useState(false)
  // Not before the site has said what they play in (`places`) and what they run.
  const inNone = places?.size === 0 && synced && away.length + campaigns.length === 0
  const asked = status === 'signedIn' && inNone && !solo
  useLayoutEffect(() => {
    if (asked && ways.current?.solo) setSolo(true)
  }, [asked])
  if (!asked) return null
  return (
    <Ways
      ref={ways}
      className="kith-block next-step"
      start={href.list}
      onStSolo={() => setSolo(true)}
      onStJoin={event => {
        event.preventDefault()
        window.location.assign(href.join(event.detail.code))
      }}
    />
  )
}
