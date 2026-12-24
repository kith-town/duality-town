/**
 * Someone else's sheet, read-only: opened from its address (`/build/c/<id>/`,
 * read from `/api/sheets/<id>`) in a browser that does not hold the
 * character, or from an older share link (`/build/s/<token>/`,
 * `/api/shared/<token>`; `server/shares.ts`). It is fetched, not stored:
 * nothing of it goes into this browser's characters. It follows the owner's
 * edits: it is fetched again every half minute while the page is in view.
 */
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useState } from 'react'
import { signIn } from '../lib/auth/session'
import { usePageTitle } from '../lib/pageTitle'
import { navigate } from '../lib/router'
import { useSignedOutHere } from '../lib/settling'
import { callName } from './callName'
import { type Character, upgrade } from './character'
import { Halves, PageName, Waiting } from './Halves'
import Sheet, { PAGE_NAMES } from './Sheet'
import { href, type SheetPage, useCharacters } from './store'

const REFRESH_MS = 30_000

type Got =
  { state: 'loading'; failed?: boolean } | { state: 'gone' } | { state: 'ok'; c: Character }

export default function Shared(
  props: ({ token: string } | { id: string }) & {
    page?: SheetPage
    /** Why a sheet that is not here may still be the player's own, when that is so. */
    unsure?: string | null
  }
) {
  const [got, setGot] = useState<Got>({ state: 'loading' })
  const { page = 'sheet' } = props
  usePageTitle(
    ...(got.state === 'ok' ? [page !== 'sheet' && PAGE_NAMES[page], callName(got.c)] : [])
  )
  const source =
    'id' in props
      ? `/api/sheets/${encodeURIComponent(props.id)}/`
      : `/api/shared/${encodeURIComponent(props.token)}/`
  const signedOut = useSignedOutHere()
  // An old link to a character this browser holds: its own sheet, at its own address.
  const local = useCharacters()
  const own = got.state === 'ok' && local.some(x => x.id === got.c.id) ? got.c.id : null
  useEffect(() => {
    if (own) navigate(href.sheet(own), true)
  }, [own])
  const [tries, setTries] = useState(0)
  // `tries` asks again, from Try now.
  useEffect(() => {
    let live = true
    /** Nothing to show yet: say so. A sheet already shown stays. */
    const failed = () =>
      live && setGot(was => (was.state === 'ok' ? was : { state: 'loading', failed: true }))
    const load = () =>
      fetch(source, { cache: 'no-store' })
        .then(async r => {
          if (!live) return
          if (r.status === 404) return setGot({ state: 'gone' })
          if (!r.ok) return failed()
          const c = upgrade((await r.json()) as Character)
          // Keep the same object when nothing changed, so nothing re-renders.
          setGot(was =>
            was.state === 'ok' && was.c.updatedAt === c.updatedAt ? was : { state: 'ok', c }
          )
        })
        .catch(failed)
    void load()
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS)
    const onShow = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onShow)
    return () => {
      live = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [source, tries])

  if (got.state === 'loading' && !got.failed) return <Waiting of="tabs">Loading the sheet…</Waiting>
  const all = { href: href.roster, label: 'All characters' }
  if (got.state === 'loading')
    return (
      <Halves
        side={
          <>
            <PageName back={all} title="Character sheet">
              <p role="status">This sheet could not be loaded. Trying again…</p>
            </PageName>
            <button type="button" className="btn" onClick={() => setTries(tries + 1)}>
              Try now
            </button>
          </>
        }
      >
        {null}
      </Halves>
    )
  if (got.state === 'gone' && props.unsure)
    return (
      <Halves
        side={
          <PageName back={all} title="Character sheet">
            <p role="status">{props.unsure}</p>
          </PageName>
        }
      >
        {null}
      </Halves>
    )
  if (got.state === 'gone')
    return (
      <Halves
        side={
          <>
            <PageName title="This sheet is not here">
              <p>Its player keeps it private, keeps it only in their own browser, or deleted it.</p>
            </PageName>
            <a className="btn" href={href.roster}>
              Build a character of your own
            </a>
          </>
        }
      >
        <div className="light-in">
          <section className="blk">
            <h2>Is it yours?</h2>
            <p>
              {signedOut ? (
                <>
                  <Button native>
                    <button type="button" className="linkish" onClick={signIn}>
                      Sign in
                    </button>
                  </Button>{' '}
                  if you saved it to your account. If not, it is only in the browser you made it in.
                </>
              ) : (
                'If it was never saved to your account, it is only in the browser you made it in.'
              )}
            </p>
          </section>
        </div>
      </Halves>
    )
  return (
    <Sheet
      key={got.c.id}
      c={got.c}
      readOnly
      page={page}
      lead={
        <div className="lead-row">
          <p>
            Someone’s sheet, read-only.
            <span className="lead-more"> It follows their changes.</span>
          </p>
          <a href={href.roster}>Build your own</a>
        </div>
      }
      // An old share link keeps its pages on the token, never the id address.
      {...('token' in props ? { at: (p: SheetPage) => href.shared(props.token, p) } : {})}
    />
  )
}
