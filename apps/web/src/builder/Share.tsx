/**
 * Two windows from the sheet. Print: the sheet (marks as they stand, or blank for
 * pencil), or the print-and-play cards. Share: who can read the sheet by its link (the kit's `st-share`, drawn in Duality Town's look by `.dt-share`).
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

import type { ShareChoice } from 'kithtown/ui/react/share'
import { Share } from 'kithtown/ui/react/share'
import { useState, useSyncExternalStore } from 'react'
import { sessionState, signIn, subscribeSession } from '../lib/auth/session'
import type { Character } from './character'
import { href, updateCharacter } from './store'
import { SHOW_ON_STREAM, streamUrl } from './stream'
import { Window } from './Window'

/**
 * Who can read the sheet (the kit's `st-share`): public by its address unless
 * the player makes it Private. No special share link: the address is the link.
 */
const CHOICES: readonly ShareChoice[] = [
  { value: 'link', label: 'Anyone with the link', description: 'Read-only, without your notes' },
  { value: 'private', label: 'Private', description: 'Only you, and your campaign’s GM and party' }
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

export function PrintDialog({ c, close }: { c: Character; close: () => void }) {
  const [blank, setBlank] = useState(true)
  return (
    <Window
      title="Print"
      close={close}
      foot={
        <>
          <a className="btn ghost" href={href.cards(c.id)}>
            Print-and-play cards
          </a>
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
        </>
      }
    >
      <label className="win-check">
        <input type="checkbox" checked={blank} onChange={e => setBlank(e.target.checked)} />
        Leave Hit Points, Stress, Armor Slots, Hope, gold and tokens empty, with lines to write on
      </label>
    </Window>
  )
}

export function ShareDialog({ c, close }: { c: Character; close: () => void }) {
  const session = useSyncExternalStore(subscribeSession, sessionState, sessionState)
  const signedIn = session.status === 'signedIn'

  const setPrivate = (hide: boolean) =>
    updateCharacter(c.id, x => {
      const { private: _, ...rest } = x
      return hide ? { ...rest, private: true } : rest
    })
  const url = sheetUrl(c.id)

  return (
    <Window title="Share" close={close}>
      <Share
        className="dt-share"
        name={`share-${c.id}`}
        legend="Link"
        value={c.private === true ? 'private' : 'link'}
        choices={CHOICES}
        url={url}
        urlLabel="This sheet’s link"
        copyLabel="Copy this sheet’s link"
        onStChange={event => {
          // The store holds the answer: the element shows it once it is saved.
          event.preventDefault()
          setPrivate(event.detail.value === 'private')
        }}
      >
        {c.private ? (
          <p className="says">Anyone else who opens the link sees nothing.</p>
        ) : signedIn ? (
          <p className="says">
            Anyone with the link can read the sheet as you play it. They can’t see your notes or
            change anything. Pasted in Discord, it shows the character’s name, class and artwork.
          </p>
        ) : (
          <p className="says">
            Others can open it once the sheet is saved to your account.{' '}
            <button type="button" className="lnk" onClick={signIn}>
              Sign in
            </button>
          </p>
        )}
      </Share>

      {SHOW_ON_STREAM && (
        <section className="blk" aria-label="Stream">
          <h3>Stream</h3>
          <div className="win-acts">
            <a className="btn ghost" href={streamUrl(c)} target="_blank" rel="noopener noreferrer">
              Show on stream
            </a>
          </div>
          <p className="says">
            Opens this character in Vellum, a HUD for OBS that sits over your webcam. The character
            travels in the link, and Vellum keeps it in your browser, not in an account. Marks you
            change here later do not follow it: open the link again to bring them over.
          </p>
        </section>
      )}
    </Window>
  )
}
