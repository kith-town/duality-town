/**
 * Print and share, from the sheet: print the sheet (marks as they stand, or
 * blank for pencil), open the print-and-play cards, and copy the sheet's link.
 *
 * The link is the sheet's own address, `/build/c/<id>/`: anyone else who opens
 * it reads the copy saved in the player's account, read-only and without
 * notes, and a chat app previews it with the character (`server/shares.ts`,
 * `server/appPage.ts`). A private character (`Character.private`) is read by
 * nobody else.
 */

import { Button } from 'kithtown/ui/react/button'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { sessionState, signIn, subscribeSession } from '../lib/auth/session'
import type { Character } from './character'
import { href, updateCharacter } from './store'

/** The address someone else opens to read this sheet: the sheet's own. */
export const sheetUrl = (id: string) => `${window.location.origin}${href.sheet(id)}`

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

export function ShareDialog({ c, close }: { c: Character; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])
  const session = useSyncExternalStore(subscribeSession, sessionState, sessionState)
  const signedIn = session.status === 'signedIn'
  const [error, setError] = useState<string | null>(null)
  const [blank, setBlank] = useState(true)
  const [copied, setCopied] = useState(false)

  const setPrivate = (hide: boolean) =>
    updateCharacter(c.id, (x) => {
      const { private: _, ...rest } = x
      return hide ? { ...rest, private: true } : rest
    })
  const url = sheetUrl(c.id)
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
        <Button native>
          <button type="button" className="dice-close" aria-label="Close" onClick={close}>
            ×
          </button>
        </Button>
      </header>
      <div className="rest-body">
        <p className="rest-sub">Print</p>
        <label className="share-check">
          <input type="checkbox" checked={blank} onChange={(e) => setBlank(e.target.checked)} />
          Leave Hit Points, Stress, Armor Slots and Hope empty, to mark in pencil
        </label>
        <div className="share-row">
          <Button native>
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
          </Button>
          <a className="btn ghost" href={href.cards(c.id)}>
            Print-and-play cards
          </a>
        </div>

        <p className="rest-sub">Link</p>
        <div className="share-row">
          <input
            className="share-url"
            readOnly
            value={url}
            aria-label="This sheet's link"
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button native>
            <button type="button" className="btn" onClick={() => copy(url)}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </Button>
        </div>
        <label className="share-check">
          <input
            type="checkbox"
            checked={c.private === true}
            onChange={(e) => setPrivate(e.target.checked)}
          />
          Private: only you can open this sheet
        </label>
        {c.private ? (
          <p className="hint">
            Anyone else who opens the link sees nothing. Your campaign's GM and party still see the
            character at the table.
          </p>
        ) : signedIn ? (
          <p className="hint">
            It is this page's address. Anyone who opens it reads the sheet as you play it, without
            your notes, and cannot change it. Pasted in Discord, it shows the character's name,
            class and artwork.
          </p>
        ) : (
          <p className="hint">
            Others can open it once the sheet is saved to your account.{' '}
            <Button native>
              <button type="button" className="linkish" onClick={signIn}>
                Sign in with Discord
              </button>
            </Button>
          </p>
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
