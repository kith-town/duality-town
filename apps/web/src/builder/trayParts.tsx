/** The dice tray's controls: a row of toggles under a heading, and a line with a number to add. */
import { Button } from 'kithtown/ui/react/button'
import { type ReactNode, useEffect, useState } from 'react'

export function Opts({ legend, children }: { legend: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="dice-opts">
      <legend>{legend}</legend>
      {children}
    </fieldset>
  )
}

export function Facet({
  on,
  onClick,
  disabled,
  title,
  children
}: {
  on: boolean
  onClick: () => void
  disabled?: boolean
  title?: string
  children: ReactNode
}) {
  return (
    <Button native>
      <button
        type="button"
        className="facet"
        aria-pressed={on}
        disabled={disabled}
        title={title}
        onClick={onClick}
      >
        {children}
      </button>
    </Button>
  )
}

/** A modifier typed in. What is typed is kept as typed, so a lone minus sign survives. */
export function NumberLine({
  id,
  label,
  value,
  set
}: {
  id: string
  label: string
  value: number
  set: (n: number) => void
}) {
  const [text, setText] = useState(String(value))
  const read = (s: string) => Math.trunc(Number(s.replace('−', '-'))) || 0
  // A reset from outside shows; the player's own typing is left alone.
  useEffect(() => setText(t => (read(t) === value ? t : String(value))), [value])
  return (
    <li>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        inputMode="text"
        value={text}
        onChange={e => {
          setText(e.target.value)
          set(read(e.target.value))
        }}
        onFocus={e => e.target.select()}
        onBlur={() => setText(String(value))}
      />
    </li>
  )
}
