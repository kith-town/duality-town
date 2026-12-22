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
import { type Character, upgrade } from './character'
import Sheet from './Sheet'
import { href, type SheetPage, useCharacters } from './store'

const REFRESH_MS = 30_000

type Got = { state: 'loading' } | { state: 'gone' } | { state: 'ok'; c: Character }

export default function Shared(props: ({ token: string } | { id: string }) & { page?: SheetPage }) {
  const [got, setGot] = useState<Got>({ state: 'loading' })
  usePageTitle(got.state === 'ok' ? got.c.name.trim() || 'Unnamed character' : undefined)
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
  useEffect(() => {
    let live = true
    const load = () =>
      fetch(source, { cache: 'no-store' })
        .then(async r => {
          if (!live) return
          if (r.status === 404) return setGot({ state: 'gone' })
          if (!r.ok) return
          const c = upgrade((await r.json()) as Character)
          // Keep the same object when nothing changed, so nothing re-renders.
          setGot(was =>
            was.state === 'ok' && was.c.updatedAt === c.updatedAt ? was : { state: 'ok', c }
          )
        })
        .catch(() => {
          // Offline: what is shown stays.
        })
    void load()
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS)
    const onShow = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onShow)
    return () => {
      live = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [source])

  if (got.state === 'loading') return <p className="muted">Loading the sheet…</p>
  if (got.state === 'gone')
    return (
      <div className="roster">
        <h1>This sheet is not here</h1>
        <p>
          Its player keeps it private, keeps it only in their own browser, or deleted it.{' '}
          <a href={href.roster}>Build a character of your own</a>
        </p>
        <p>
          Is it yours?{' '}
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
      </div>
    )
  return (
    <>
      <p className="shared-note">
        Someone’s sheet, read-only. It follows their changes.{' '}
        <a href={href.roster}>Build your own</a>
      </p>
      <Sheet
        key={got.c.id}
        c={got.c}
        readOnly
        page={props.page ?? 'sheet'}
        // An old share link keeps its pages on the token, never the id address.
        {...('token' in props ? { at: (p: SheetPage) => href.shared(props.token, p) } : {})}
      />
    </>
  )
}
