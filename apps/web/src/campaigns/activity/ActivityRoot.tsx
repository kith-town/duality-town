/**
 * The Campaigns app as a Discord Activity. Discord launches the Activity at
 * the site's root with its frame's ids; the Worker answers with this app's
 * page, marked `data-activity` from the start (`src/server/activity.ts`), so
 * the site's header and footer never show. Here the Embedded App SDK signs the
 * player in (the kit's `startActivity`: no sign-in screen, they are already in
 * Discord), then the app runs under the Activity's bar: who is in it, and the
 * way home. A link to a page outside Campaigns opens in the player's browser.
 *
 * The SDK reads the frame's ids from the launch address, so the address moves
 * to `/campaigns/` only once it has signed in.
 */

import type { ActivitySdk } from 'kithtown/worker/activity/browser'
import { startActivity } from 'kithtown/worker/activity/browser'
import { type ReactNode, useEffect, useState } from 'react'
import { AUTH_PATHS } from '../../lib/auth/paths'
import { navigate } from '../../lib/router'
import { href } from '../store'
import { activityLinkTarget } from './frame'
import { activityStore, useActivity } from './store'

/** How many faces the bar shows before it counts the rest. */
const FACES = 5

const WORDS = {
  unset: 'This Activity is not set up yet.',
  refused: 'Discord did not sign you in. Close the Activity and open it again.',
  wentWrong: 'Something went wrong starting the Activity. Close it and open it again.',
}

type Phase = { kind: 'signing-in' } | { kind: 'stopped'; reason: string }

export function ActivityRoot({ children }: { children: ReactNode }) {
  const activity = useActivity()
  const [phase, setPhase] = useState<Phase>({ kind: 'signing-in' })

  useEffect(
    () =>
      startActivity({
        store: activityStore,
        path: AUTH_PATHS.activity,
        loadSdk: async (clientId) => {
          const { DiscordSDK } = await import('@discord/embedded-app-sdk')
          const sdk: ActivitySdk = new DiscordSDK(clientId)
          return sdk
        },
        words: WORDS,
        onStopped: (reason) => setPhase({ kind: 'stopped', reason }),
      }),
    [],
  )

  // Signed in: the launch address has served its turn, and the app opens on its list.
  const signedIn = activity !== null
  useEffect(() => {
    if (signedIn && !window.location.pathname.startsWith(href.list)) navigate(href.list, true)
  }, [signedIn])

  // Heard after the app's own router (which takes a press inside Campaigns
  // first): any other link would load a page into the frame and end the
  // Activity, so it opens outside Discord instead.
  const openOutside = activity?.openOutside
  useEffect(() => {
    if (!openOutside) return
    const pressed = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (link === null || link.hasAttribute('download')) return
      const target = activityLinkTarget(link.getAttribute('href') ?? '', window.location.origin)
      if (target === null) return
      event.preventDefault()
      if (target.kind === 'route') navigate(target.path)
      else openOutside(target.url)
    }
    document.addEventListener('click', pressed)
    return () => document.removeEventListener('click', pressed)
  }, [openOutside])

  if (activity === null)
    return (
      <div className="activity-splash">
        <p className="activity-name">
          DUALITY<span className="tld">.TOWN</span>
        </p>
        <p role="status">
          {phase.kind === 'signing-in' ? 'Signing you in with Discord…' : phase.reason}
        </p>
      </div>
    )

  const faces = activity.people.slice(0, FACES)
  const more = activity.people.length - faces.length
  return (
    <div className="activity-shell">
      <header className="activity-bar">
        <a className="activity-home" href={href.list}>
          DUALITY<span className="tld">.TOWN</span>
        </a>
        <ul className="activity-faces" aria-label="In the Activity">
          {faces.map((person) => (
            <li key={person.id} title={person.name}>
              <img src={person.avatarUrl} alt={person.name} />
            </li>
          ))}
          {more > 0 && <li className="activity-more">+{more}</li>}
        </ul>
      </header>
      {children}
      <p className="activity-legal">
        Daggerheart™ Compatible. Built on the Daggerheart System Reference Document 2.0,{' '}
        <a href="/license/">used under the DPCGL</a>.
      </p>
    </div>
  )
}
