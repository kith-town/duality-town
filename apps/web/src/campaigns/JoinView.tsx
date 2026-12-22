import { Button } from 'kithtown/ui/react/button'
import { inActivityFrame } from 'kithtown/worker/activity/browser'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { SESSION_UNKNOWN, sessionState, signIn, subscribeSession } from '../lib/auth/session'
import { usePageTitle } from '../lib/pageTitle'
import { navigate } from '../lib/router'
import { type Invited, joinTable, Refused, readInvite } from '../table/tables'
import { href } from './store'

/**
 * `/campaigns/join/<invite>/`: which campaign it is and who runs it, then the press that takes the
 * seat. Somebody in it already goes straight to it.
 */
export function JoinView({ invite }: { invite: string }) {
  const session = useSyncExternalStore(subscribeSession, sessionState)
  const [asked, setAsked] = useState<Invited | null>(null)
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [tries, setTries] = useState(0)

  // Read again as the session changes: only then is it known who is in already.
  useEffect(() => {
    if (session.status === 'loading') return
    let gone = false
    // What was read for another session, or another invite, no longer stands.
    setAsked(null)
    setError(null)
    readInvite(invite)
      .then(i => !gone && setAsked(i))
      .catch(e => !gone && setError(e as Error))
    return () => {
      gone = true
    }
  }, [session.status, invite, tries])

  // Left before the answer: it must not pull them back here.
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])
  const join = async () => {
    setJoining(true)
    setError(null)
    try {
      const t = await joinTable(invite)
      if (!here.current) return
      const to = t.role === 'gm' && t.campaignId ? href.campaign(t.campaignId) : href.table(t.id)
      // In the Discord Activity a page load would end it: the app moves instead.
      if (inActivityFrame(window.location.hostname)) navigate(to, true)
      else window.location.replace(to)
    } catch (e) {
      if (!here.current) return
      setError(e as Error)
      setJoining(false)
    }
  }
  const back = session.status === 'signedIn' && asked?.joined === true
  // Once, when it is known they are in.
  useEffect(() => {
    if (back) void join()
  }, [back])

  const name = asked && (asked.name.trim() || 'Untitled campaign')
  usePageTitle(name ? `Join ${name}` : undefined)
  return (
    <div className="camp-missing">
      <h1>{name ? `Join ${name}` : 'Join a campaign'}</h1>
      {session.status === 'loading' && session.failed ? (
        <p role="status">{SESSION_UNKNOWN}</p>
      ) : error && !(error instanceof Refused) ? (
        <>
          <p role="alert">The invite could not be read. Check your connection.</p>
          <Button native variant="primary">
            <button type="button" className="btn" onClick={() => setTries(tries + 1)}>
              Try again
            </button>
          </Button>
        </>
      ) : error ? (
        <p>
          {error.message}.{error.status === 404 && ' Ask your GM for a new link.'}{' '}
          <a href={href.list}>All campaigns</a>
        </p>
      ) : !asked || joining || back ? (
        <p className="muted">{asked ? 'Joining…' : 'Reading the invite…'}</p>
      ) : (
        <>
          <p>
            {asked.gmName || 'Your GM'} invited you to play. Join, then bring a character from the
            Build section.
          </p>
          <Button native variant="primary">
            {session.status === 'signedIn' ? (
              <button type="button" className="btn" onClick={() => void join()}>
                Join campaign
              </button>
            ) : (
              <button type="button" className="btn" onClick={signIn}>
                Sign in to join
              </button>
            )}
          </Button>
        </>
      )}
    </div>
  )
}
