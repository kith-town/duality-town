/**
 * Print and share, from the sheet: print the sheet (marks as they stand, or
 * blank for pencil), open the print-and-play cards, and make a read-only link
 * that anyone can open (`server/shares.ts`).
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

/** The address someone else opens to read this sheet. */
export const sharedUrl = (token: string) => `${window.location.origin}/build/${href.shared(token)}`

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

type Link = { state: 'loading' } | { state: 'none' } | { state: 'on'; token: string }

export function ShareDialog({ c, close }: { c: Character; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])
  const session = useSyncExternalStore(subscribeSession, sessionState, sessionState)
  const signedIn = session.status === 'signedIn'
  const [link, setLink] = useState<Link>({ state: 'loading' })
  const [error, setError] = useState<string | null>(null)
  const [blank, setBlank] = useState(true)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!signedIn) return
    let live = true
    fetch(`${API}${c.id}/share/`, { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<{ token: string | null }>) : { token: null }))
      .then(({ token }) => live && setLink(token ? { state: 'on', token } : { state: 'none' }))
      .catch(() => live && setLink({ state: 'none' }))
    return () => {
      live = false
    }
  }, [c.id, signedIn])

  const make = async () => {
    setError(null)
    setLink({ state: 'loading' })
    try {
      await saveToAccount(c)
      const res = await fetch(`${API}${c.id}/share/`, {
        method: 'POST',
        credentials: 'same-origin',
      })
      if (!res.ok)
        throw new Error(((await res.json()) as { errorMessage?: string }).errorMessage ?? '')
      const { token } = (await res.json()) as { token: string }
      setLink({ state: 'on', token })
    } catch (e) {
      setLink({ state: 'none' })
      setError((e as Error).message || 'Your account could not be reached. Try again.')
    }
  }
  const stop = async () => {
    setError(null)
    const res = await fetch(`${API}${c.id}/share/`, {
      method: 'DELETE',
      credentials: 'same-origin',
    }).catch(() => null)
    if (res?.ok) setLink({ state: 'none' })
    else setError('Your account could not be reached. The link still works.')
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
        ) : link.state === 'none' ? (
          <>
            <p className="hint">
              Anyone with the link sees this sheet as you play it, and cannot change it. Your notes
              stay private.
            </p>
            <div className="share-row">
              <button type="button" className="btn" onClick={make}>
                Make a link
              </button>
            </div>
          </>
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
              It follows your changes and leaves out your notes.{' '}
              <button type="button" className="linkish" onClick={stop}>
                Stop sharing
              </button>{' '}
              and the link stops working.
            </p>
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
