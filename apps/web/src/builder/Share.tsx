/**
 * Print and share, from the sheet: print the sheet (marks as they stand, or
 * blank for pencil), open the print-and-play cards, and copy the sheet's
 * read-only link, `/c/<token>/`, that anyone can open and a chat app previews
 * (`server/shares.ts`, `server/characterPage.ts`). Every character's link is
 * public unless its player makes the character private.
 *
 * A link shows the account's saved copy, so it needs a signed-in player; the
 * character is sent to the account first, so the link never shows a stale sheet.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { sessionState, signIn, subscribeSession } from '../lib/auth/session'
import type { Character } from './character'
import { href } from './store'
import { saveToAccount } from './sync'

const API = '/api/characters/'

/** The address someone else opens to read this sheet: a path, so chat apps can preview it. */
export const sharedUrl = (token: string) => `${window.location.origin}/c/${token}/`

/** Print the page; with `blank`, the tracks print empty for marking in pencil. */
export function printSheet(blank: boolean) {
  const root = document.documentElement
  root.classList.toggle('print-blank', blank)
  const done = () => {
    root.classList.remove('print-blank')
    window.removeEventListener('afterprint', done)
  }
  window.addEventListener('afterprint', done)
  window.print()
}

type Link =
  | { state: 'loading' }
  | { state: 'failed' }
  | { state: 'on'; token: string; private: boolean }

type Answer = { token: string | null; private: boolean; errorMessage?: string }

export function ShareDialog({ c, close }: { c: Character; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])
  const session = useSyncExternalStore(subscribeSession, sessionState, sessionState)
  const signedIn = session.status === 'signedIn'
  const [link, setLink] = useState<Link>({ state: 'loading' })
  const [error, setError] = useState<string | null>(null)
  const [blank, setBlank] = useState(true)
  const [copied, setCopied] = useState(false)

  /** The link, made the first time: the character is saved to the account first. */
  const ask = async (method: 'POST' | 'PATCH', hide?: boolean): Promise<Link> => {
    await saveToAccount(c)
    const res = await fetch(`${API}${c.id}/share/`, {
      method,
      credentials: 'same-origin',
      ...(hide === undefined
        ? {}
        : {
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ private: hide }),
          }),
    })
    const body = (await res.json()) as Answer
    if (!res.ok || !body.token) throw new Error(body.errorMessage ?? '')
    return { state: 'on', token: body.token, private: body.private }
  }

  useEffect(() => {
    if (!signedIn) return
    let live = true
    const fail = (e: unknown) => {
      if (!live) return
      setLink({ state: 'failed' })
      setError((e as Error).message || 'Your account could not be reached. Try again.')
    }
    fetch(`${API}${c.id}/share/`, { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<Answer>) : Promise.reject(new Error(''))))
      .then(async (got) => {
        const next: Link = got.token
          ? { state: 'on', token: got.token, private: got.private }
          : await ask('POST')
        if (live) setLink(next)
      })
      .catch(fail)
    return () => {
      live = false
    }
  }, [c.id, signedIn])

  const setPrivate = async (hide: boolean) => {
    setError(null)
    const was = link
    setLink({ state: 'loading' })
    try {
      setLink(await ask('PATCH', hide))
    } catch (e) {
      setLink(was)
      setError((e as Error).message || 'Your account could not be reached. Try again.')
    }
  }
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Copying is blocked here: select the link and copy it.')
    }
  }

  return (
    <dialog className="rest share" ref={dialog} onClose={close} aria-labelledby="share-title">
      <header className="rest-head">
        <h2 id="share-title">Print and share</h2>
        <button type="button" className="dice-close" aria-label="Close" onClick={close}>
          ×
        </button>
      </header>
      <div className="rest-body">
        <p className="rest-sub">Print</p>
        <label className="share-check">
          <input type="checkbox" checked={blank} onChange={(e) => setBlank(e.target.checked)} />
          Leave Hit Points, Stress, Armor Slots and Hope empty, to mark in pencil
        </label>
        <div className="share-row">
          <button
            type="button"
            className="btn"
            onClick={() => {
              close()
              // After the dialog has gone, so it is not on the paper.
              setTimeout(() => printSheet(blank), 50)
            }}
          >
            Print the sheet
          </button>
          <a className="btn ghost" href={href.cards(c.id)}>
            Print-and-play cards
          </a>
        </div>

        <p className="rest-sub">Read-only link</p>
        {!signedIn ? (
          <p className="hint">
            A link shows the copy saved in your account.{' '}
            <button type="button" className="linkish" onClick={signIn}>
              Sign in with Discord
            </button>{' '}
            to share this sheet.
          </p>
        ) : link.state === 'loading' ? (
          <p className="hint">Asking your account…</p>
        ) : link.state === 'failed' ? null : (
          <>
            {link.private ? (
              <p className="hint">
                This character is private: its link shows nothing, to anyone. Your campaign's GM and
                party still see it at the table.
              </p>
            ) : (
              <>
                <div className="share-row">
                  <input
                    className="share-url"
                    readOnly
                    value={sharedUrl(link.token)}
                    aria-label="Read-only link"
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <button type="button" className="btn" onClick={() => copy(sharedUrl(link.token))}>
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="hint">
                  Anyone with the link sees this sheet as you play it, and cannot change it. It
                  follows your changes and leaves out your notes. Pasted in Discord, it shows the
                  character's name, class and artwork.
                </p>
              </>
            )}
            <label className="share-check">
              <input
                type="checkbox"
                checked={link.private}
                onChange={(e) => setPrivate(e.target.checked)}
              />
              Private: nobody else can open this sheet from a link
            </label>
          </>
        )}
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
      </div>
    </dialog>
  )
}
