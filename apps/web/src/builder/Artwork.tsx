/**
 * The character's artwork on the sheet: the player's own picture, or an empty
 * frame that takes one. The picture is shown whole (never cropped) on sunk
 * paper, and the frame fills the column it sits in, so it uses the room beside
 * the vitals rather than adding height. Add, Replace and Remove ride in the
 * card's strip. Where a picture is kept is `portrait.ts`'s business.
 */
import { useRef, useState } from 'react'
import { sessionState } from '../lib/auth/session'
import type { Character, Portrait } from './character'
import { forgetLocal, keep, PortraitRefused, portraitSrc } from './portrait'
import { updateCharacter } from './store'

export function Artwork({ c }: { c: Character }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** The address that failed to load (a file gone from storage): the frame shows empty, not broken. */
  const [failed, setFailed] = useState<string | null>(null)

  const src = portraitSrc(c)
  const shown = src !== null && src !== failed
  const name = c.name || 'this character'
  const save = (portrait: Portrait | null) => updateCharacter(c.id, (x) => ({ ...x, portrait }))

  const pick = async (file: File) => {
    setBusy(true)
    setError(null)
    try {
      save(await keep(c.id, file, sessionState().status === 'signedIn'))
      setFailed(null)
    } catch (err) {
      setError(
        err instanceof PortraitRefused ? err.message : 'The picture was not saved. Try again.',
      )
    } finally {
      setBusy(false)
    }
  }
  const remove = () => {
    forgetLocal(c.id)
    save(null)
    setError(null)
  }
  const choose = () => input.current?.click()
  const local = c.portrait?.kind === 'local'

  return (
    <div className="box vcard art">
      <div className="box-label">
        <span>Artwork</span>
        {c.portrait && (
          <span className="art-actions">
            <button
              type="button"
              className="strip-btn"
              disabled={busy}
              onClick={choose}
              aria-label={`Replace the artwork of ${name}`}
            >
              {busy ? 'Saving…' : 'Replace'}
            </button>
            <button
              type="button"
              className="strip-btn ghost"
              disabled={busy}
              onClick={remove}
              aria-label={`Remove the artwork of ${name}`}
            >
              Remove
            </button>
          </span>
        )}
      </div>
      {shown ? (
        <div className="art-frame">
          <img src={src} alt={`Artwork of ${name}`} onError={() => setFailed(src)} />
        </div>
      ) : (
        <button type="button" className="art-frame art-empty" disabled={busy} onClick={choose}>
          <b>{busy ? 'Saving…' : 'Add artwork'}</b>
          <small>JPEG, PNG or WebP</small>
        </button>
      )}
      {(error || (local && shown)) && (
        <p className={`art-note${error ? ' error' : ''}`} role={error ? 'alert' : undefined}>
          {error ?? 'Kept in this browser only. Sign in to keep it with the character.'}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="sr-only"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void pick(file)
        }}
      />
    </div>
  )
}
