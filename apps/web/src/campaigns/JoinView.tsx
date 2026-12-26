import { Button } from 'kithtown/ui/react/button'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { WaitingLines } from '../builder/Ghosts'
import { SESSION_UNKNOWN, sessionState, signIn, subscribeSession } from '../lib/auth/session'
import { usePageTitle } from '../lib/pageTitle'
import type { Invited } from '../table/protocol'
import { joinTable, Refused, readInvite } from '../table/tables'
import { Told } from './parts'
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
  const [notJoined, setNotJoined] = useState<string | null>(null)
  const join = async () => {
    setJoining(true)
    setError(null)
    setNotJoined(null)
    try {
      const t = await joinTable(invite)
      if (!here.current) return
      window.location.replace(
        t.role === 'gm' && t.campaignId ? href.campaign(t.campaignId) : href.table(t.id)
      )
    } catch (e) {
      if (!here.current) return
      // Not valid any more; else nothing is wrong with the invite, and they may press again.
      if (e instanceof Refused && e.status === 404) setError(e)
      else setNotJoined((e as Error).message)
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
    <Told
      title={name ? `Join ${name}` : 'Join a campaign'}
      back={{ href: href.list, label: 'All campaigns' }}
    >
      {session.status === 'loading' && session.failed ? (
        <p role="status">{SESSION_UNKNOWN}</p>
      ) : error && !(error instanceof Refused) ? (
        <>
          <p role="alert">The invite could not be read. Check your connection.</p>
          <Button native>
            <button type="button" className="btn" onClick={() => setTries(tries + 1)}>
              Try again
            </button>
          </Button>
        </>
      ) : error ? (
        <p>
          {error.message}.{error.status === 404 && ' Ask your GM for a new link.'}
        </p>
      ) : !asked ? (
        <WaitingLines lines={2} label="Reading the invite…" />
      ) : joining || (back && !notJoined) ? (
        <p className="says">Joining…</p>
      ) : (
        <>
          <p>
            {asked.gmName || 'Your GM'} invited you to play. Join, then bring a character from the
            Builder.
          </p>
          <Button native>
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
          {notJoined && (
            <p className="live-error" role="alert">
              {notJoined}
            </p>
          )}
        </>
      )}
    </Told>
  )
}
