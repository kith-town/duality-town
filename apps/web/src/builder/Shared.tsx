/**
 * Someone's sheet, opened from its read-only link (`/c/<token>/`, which sends
 * the browser here, `#/s/<token>`; `server/shares.ts`). It is fetched, not stored: nothing of it
 * goes into this browser's characters. It follows the owner's edits: it is
 * fetched again every half minute while the page is in view.
 */
import { useEffect, useState } from 'react'
import { type Character, upgrade } from './character'
import Sheet from './Sheet'
import { href, useCharacters } from './store'

const REFRESH_MS = 30_000

type Got = { state: 'loading' } | { state: 'gone' } | { state: 'ok'; c: Character }

export default function Shared({ token }: { token: string }) {
  const [got, setGot] = useState<Got>({ state: 'loading' })
  const local = useCharacters()
  useEffect(() => {
    let live = true
    const load = () =>
      fetch(`/api/shared/${encodeURIComponent(token)}/`, { cache: 'no-store' })
        .then(async (r) => {
          if (!live) return
          if (r.status === 404) return setGot({ state: 'gone' })
          if (!r.ok) return
          const c = upgrade((await r.json()) as Character)
          // Keep the same object when nothing changed, so nothing re-renders.
          setGot((was) =>
            was.state === 'ok' && was.c.updatedAt === c.updatedAt ? was : { state: 'ok', c },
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
  }, [token])

  if (got.state === 'loading') return <p className="muted">Loading the sheet…</p>
  if (got.state === 'gone')
    return (
      <div className="roster">
        <h1>This link does not show a character</h1>
        <p>
          Its player made it private, or deleted it.{' '}
          <a href={href.roster}>Build a character of your own</a>
        </p>
      </div>
    )
  // The player's own link, opened where they keep the character: their sheet is a click away.
  const mine = local.some((x) => x.id === got.c.id && x.name === got.c.name)
  return (
    <>
      <p className="shared-note">
        {mine ? (
          <>
            This is how others see your sheet. <a href={href.sheet(got.c.id)}>Open your sheet</a>
          </>
        ) : (
          <>
            A read-only sheet someone shared. It follows their changes.{' '}
            <a href={href.roster}>Build your own</a>
          </>
        )}
      </p>
      <Sheet key={got.c.id} c={got.c} readOnly />
    </>
  )
}
