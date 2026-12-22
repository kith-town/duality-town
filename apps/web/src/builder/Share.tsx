/**
 * Print and share, from the sheet: print the sheet (marks as they stand, or
 * blank for pencil), open the print-and-play cards, and who can read the sheet
 * by its link (the kit's `st-share`, drawn in Duality Town's look by `.dt-share`).
 *
 * The link is the sheet's own address, `/build/c/<id>/`: anyone else who opens
 * it reads the copy saved in the player's account, read-only and without
 * notes, and a chat app previews it with the character (`server/shares.ts`,
 * `server/appPage.ts`). A private character (`Character.private`) is read by
 * nobody else.
 *
 * Show on stream opens the character in Vellum, the stream HUD, with the
 * character carried in the link itself (`stream.ts`), so it works signed out
 * and for a private sheet. Hidden for now: `SHOW_ON_STREAM` brings it back.
 */

import { Button } from 'kithtown/ui/react/button'
import type { ShareChoice } from 'kithtown/ui/react/share'
import { Share } from 'kithtown/ui/react/share'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { sessionState, signIn, subscribeSession } from '../lib/auth/session'
import type { Character } from './character'
import { href, updateCharacter } from './store'
import { SHOW_ON_STREAM, streamUrl } from './stream'

/**
 * Who can read the sheet (the kit's `st-share`): public by its address unless
 * the player makes it Private. No special share link: the address is the link.
 */
const CHOICES: readonly ShareChoice[] = [
  { value: 'link', label: 'Anyone with the link', description: 'Read-only, without your notes' },
  { value: 'private', label: 'Private', description: 'Only you can open this sheet' }
]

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
  const [blank, setBlank] = useState(true)

  const setPrivate = (hide: boolean) =>
    updateCharacter(c.id, x => {
      const { private: _, ...rest } = x
      return hide ? { ...rest, private: true } : rest
    })
  const url = sheetUrl(c.id)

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
          <input type="checkbox" checked={blank} onChange={e => setBlank(e.target.checked)} />
          Leave Hit Points, Stress, Armor Slots, Hope, gold and tokens empty, with lines to write on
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

        <Share
          className="dt-share"
          name={`share-${c.id}`}
          legend="Link"
          value={c.private === true ? 'private' : 'link'}
          choices={CHOICES}
          url={url}
          urlLabel="This sheet's link"
          copyLabel="Copy this sheet's link"
          onStChange={event => {
            // The store holds the answer: the element shows it once it is saved.
            event.preventDefault()
            setPrivate(event.detail.value === 'private')
          }}
        >
          {c.private ? (
            <p className="hint">
              Anyone else who opens the link sees nothing. Your campaign's GM and party still see
              the character at the table.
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
                  Sign in
                </button>
              </Button>
            </p>
          )}
        </Share>

        {SHOW_ON_STREAM && (
          <>
            <p className="rest-sub">Stream</p>
            <div className="share-row">
              <a
                className="btn ghost"
                href={streamUrl(c)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Show on stream
              </a>
            </div>
            <p className="hint">
              Opens this character in Vellum, a HUD for OBS that sits over your webcam. The
              character travels in the link, and Vellum keeps it in your browser, not in an account.
              Marks you change here later do not follow it: open the link again to bring them over.
            </p>
          </>
        )}
      </div>
    </dialog>
  )
}
