/**
 * The character's artwork on the sheet: the player's own picture, or an empty
 * frame that takes one. It sits at the top left, beside the name bar and the
 * traits, as a portrait does on most character sheets. The picture is shown
 * whole (never cropped) on sunk paper; On the Story page Replace and
 * Remove sit along its foot.
 * Where a picture is kept is `portrait.ts`'s business.
 */

import { Button } from 'kithtown/ui/react/button'
import { useRef, useState } from 'react'
import { sessionState } from '../lib/auth/session'
import { captureException } from '../lib/observability'
import type { Character, Portrait } from './character'
import { forgetLocal, keep, PortraitRefused, portraitSrc } from './portrait'
import { updateCharacter } from './store'

export function Artwork({
  c,
  readOnly = false,
  edit = false
}: {
  c: Character
  readOnly?: boolean
  /** On the Story page: with Replace and Remove. Elsewhere a picture is only shown. */
  edit?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** The address that failed to load (a file gone from storage): the frame shows empty, not broken. */
  const [failed, setFailed] = useState<string | null>(null)

  const src = portraitSrc(c)
  const shown = src !== null && src !== failed
  const name = c.name || 'this character'
  const save = (portrait: Portrait | null) => updateCharacter(c.id, x => ({ ...x, portrait }))

  const pick = async (file: File) => {
    setBusy(true)
    setError(null)
    try {
      save(await keep(c.id, file, sessionState().status === 'signedIn'))
      setFailed(null)
    } catch (err) {
      if (!(err instanceof PortraitRefused))
        captureException(err, undefined, { tags: { step: 'artwork' } })
      setError(
        err instanceof PortraitRefused ? err.message : 'The picture was not saved. Try again.'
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
    <div className="art">
      {shown ? (
        <div className="art-frame">
          <img src={src} alt={`Artwork of ${name}`} onError={() => setFailed(src)} />
        </div>
      ) : (
        <Button native>
          <button type="button" className="art-frame art-empty" disabled={busy} onClick={choose}>
            <b>{busy ? 'Saving…' : 'Add artwork'}</b>
            <small>JPEG, PNG or WebP</small>
          </button>
        </Button>
      )}
      {edit && c.portrait && !readOnly && (
        <span className="art-actions">
          {local && shown && (
            <span
              className="art-local"
              title="Kept in this browser only. Sign in to keep it with the character."
            >
              This browser
            </span>
          )}
          <Button native>
            <button
              type="button"
              className="strip-btn"
              disabled={busy}
              onClick={choose}
              aria-label={`Replace the artwork of ${name}`}
            >
              {busy ? 'Saving…' : 'Replace'}
            </button>
          </Button>
          <Button native variant="quiet">
            <button
              type="button"
              className="strip-btn ghost"
              disabled={busy}
              onClick={remove}
              aria-label={`Remove the artwork of ${name}`}
            >
              Remove
            </button>
          </Button>
        </span>
      )}
      {error && (
        <p className="art-note error" role="alert">
          {error}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="sr-only"
        aria-hidden="true"
        tabIndex={-1}
        onChange={e => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void pick(file)
        }}
      />
    </div>
  )
}
