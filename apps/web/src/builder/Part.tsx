/** A part of a page under its own heading: a word beside it, and what changes it at the line's end. */
import type { ReactNode } from 'react'

export function Part({
  name,
  heading = <h2>{name}</h2>,
  of,
  act,
  children
}: {
  name: string
  /** In place of the plain heading: one that explains itself (`Note`). */
  heading?: ReactNode
  /** Quiet, beside the heading: how many there are, who sees them. */
  of?: ReactNode
  act?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="tale" aria-label={name}>
      <div className="part-head">
        {heading}
        {of && <span className="of">{of}</span>}
        {act}
      </div>
      {children}
    </section>
  )
}
