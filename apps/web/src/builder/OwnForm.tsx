/**
 * The form for something a player writes in on their sheet, an item or a project: its name, then
 * how many and a note once it has one. One being changed also has Remove, Cancel and Save.
 */
import { pressable } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import type { ReactNode } from 'react'

export function OwnForm({
  label,
  className = 'inv-add',
  name,
  setName,
  nameLabel,
  newLabel,
  maxName,
  submit,
  editing,
  onSubmit,
  onCancel,
  onRemove,
  children
}: {
  label: string
  className?: string
  name: string
  setName: (name: string) => void
  /** What a screen reader calls the name's box, and the words in an empty new one. */
  nameLabel: string
  newLabel: string
  maxName: number
  submit: string
  /** It changes one there already is. */
  editing: boolean
  /** Sent only with a name. */
  onSubmit: () => void
  onCancel?: (() => void) | undefined
  onRemove?: (() => void) | undefined
  children: ReactNode
}) {
  const ok = name.trim() !== ''
  const send = (
    <Button native size="sm">
      <button type="submit" className="mini" disabled={!ok}>
        {submit}
      </button>
    </Button>
  )
  return (
    <form
      className={className}
      aria-label={label}
      onSubmit={e => {
        e.preventDefault()
        if (ok) onSubmit()
      }}
      onKeyDown={e => {
        if (e.key !== 'Escape' || !onCancel) return
        e.preventDefault()
        onCancel()
      }}
    >
      <div className="inv-row">
        <input
          className="inv-in"
          value={name}
          placeholder={editing ? 'Name' : newLabel}
          aria-label={nameLabel}
          maxLength={maxName}
          // biome-ignore lint/a11y/noAutofocus: the player just asked to edit this
          autoFocus={editing}
          onChange={e => setName(e.target.value)}
        />
        {!editing && send}
      </div>
      {(editing || ok) && children}
      {editing && (
        <div className="inv-row inv-actions">
          {onRemove && (
            <Button native size="sm">
              <button type="button" className="mini inv-remove" onClick={onRemove}>
                Remove
              </button>
            </Button>
          )}
          {onCancel && (
            <Button native size="sm">
              <button type="button" className="mini" onClick={onCancel}>
                Cancel
              </button>
            </Button>
          )}
          {send}
        </div>
      )}
    </form>
  )
}

/** A number from 1 to `max`, one step at a time or typed. */
export function Count({
  value,
  set,
  max,
  label,
  fewer,
  more,
  title,
  children
}: {
  value: number
  set: (n: number) => void
  max: number
  label: string
  fewer: string
  more: string
  title?: string
  /** Its name in view, before it. */
  children?: ReactNode
}) {
  const put = (n: number) => set(Math.min(max, Math.max(1, n)))
  return (
    <span className="inv-count" title={title}>
      {children}
      <Button native>
        <button type="button" aria-label={fewer} {...pressable(value <= 1, () => put(value - 1))}>
          −
        </button>
      </Button>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={max}
        value={value}
        aria-label={label}
        onChange={e => put(Number(e.target.value) || 1)}
      />
      <Button native>
        <button type="button" aria-label={more} {...pressable(value >= max, () => put(value + 1))}>
          +
        </button>
      </Button>
    </span>
  )
}

export function NoteIn({
  value,
  set,
  max
}: {
  value: string
  set: (note: string) => void
  max: number
}) {
  return (
    <input
      className="inv-in"
      value={value}
      placeholder="Note (optional)"
      aria-label="Note"
      maxLength={max}
      onChange={e => set(e.target.value)}
    />
  )
}
