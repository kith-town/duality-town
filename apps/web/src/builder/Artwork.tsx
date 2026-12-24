/**
 * The character's artwork on the sheet: the player's own picture, or an empty
 * frame that takes one. It sits at the top of the dark half, beside the name.
 * The picture is shown whole, never cropped. On the Story page it is large, with
 * Replace and Remove under it.
 * Where a picture is kept is `portrait.ts`'s business.
 */

import { useRef, useState } from 'react'
import { sessionState } from '../lib/auth/session'
import { captureException } from '../lib/observability'
import type { Character, Portrait } from './character'
import { forgetLocal, keep, PortraitRefused, portraitSrc } from './portrait'
import { updateCharacter } from './store'

export function Artwork({
  c,
  readOnly = false,
  edit = false,
  small
}: {
  c: Character
  readOnly?: boolean
  /** On the Story page: with Replace and Remove. Elsewhere a picture is only shown. */
  edit?: boolean
  /** In a phone's name row: the picture leads to this address, the Story page's, to be changed there. */
  small?: string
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
  // Someone else's sheet has no empty frame to fill.
  if (readOnly && !shown) return null

  const picture = shown && (
    <img src={src} alt={`Artwork of ${name}`} onError={() => setFailed(src)} />
  )
  const says = busy ? 'Saving…' : 'Add artwork'

  return (
    <div className="art">
      {shown ? (
        <div className="art-frame">
          {small && !readOnly ? <a href={small}>{picture}</a> : picture}
        </div>
      ) : (
        <button
          type="button"
          className="art-empty"
          title="A JPEG, PNG or WebP picture"
          aria-label={small ? says : undefined}
          disabled={busy}
          onClick={choose}
        >
          {small ? <span aria-hidden="true">{busy ? '…' : '+'}</span> : says}
        </button>
      )}
      {edit && c.portrait && !readOnly && (
        <span className="art-actions">
          <button
            type="button"
            className="lnk"
            disabled={busy}
            onClick={choose}
            aria-label={`Replace the artwork of ${name}`}
          >
            {busy ? 'Saving…' : 'Replace'}
          </button>
          <button
            type="button"
            className="lnk"
            disabled={busy}
            onClick={remove}
            aria-label={`Remove the artwork of ${name}`}
          >
            Remove
          </button>
          {local && shown && (
            <span className="says">
              Kept in this browser. Sign in to keep it with the character.
            </span>
          )}
        </span>
      )}
      {error && (
        <p className="art-note" role="alert">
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
