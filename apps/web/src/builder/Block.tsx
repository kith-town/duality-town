/**
 * One thing with rules to read: a domain card, a feature, a rule of the campaign's. It is a tint of
 * what it belongs to and nothing else: no line, no box in a box, no badges. Its name opens a note
 * with the rest (what sort of thing it is, its SRD page), which paper has in full beside the name.
 */
import type { CSSProperties, ReactNode } from 'react'
import { Note } from './Note'

/** Rules text too long to keep whole on paper: about a third of a page in one of its columns. */
export const isLong = (text: string) => text.length > 600

export function Block({
  name,
  color,
  from,
  note,
  paper,
  page,
  href,
  acts,
  foot,
  long = false,
  className = '',
  children
}: {
  name: string
  /** The colour of what it belongs to: a domain's. Without one it is a plain tint. */
  color?: string | undefined
  /** At the end of the name's line: what it comes from. */
  from?: ReactNode
  /** What the note on its name says. */
  note?: ReactNode
  /** What paper has beside the name, which has no notes. */
  paper?: string | undefined
  page?: number | undefined
  href?: string | undefined
  acts?: ReactNode
  /** What it tracks and what it does: counters, limited uses, its roll. */
  foot?: ReactNode
  /** On paper it may run on into the next column (`isLong`). */
  long?: boolean
  className?: string
  children?: ReactNode
}) {
  return (
    <article
      className={`blk ${className}`.trim()}
      style={color ? ({ '--t': color } as CSSProperties) : undefined}
      data-tint={color ? '' : undefined}
      data-long={long ? '' : undefined}
    >
      <header className="blk-head">
        <Note as="h3" title={name} text={note} page={page} href={href} acts={acts}>
          {name}
        </Note>
        {from && <span className="from">{from}</span>}
        {(paper || page) && (
          <span className="from print-only">
            {[paper, page && `SRD p.${page}`].filter(Boolean).join(', ')}
          </span>
        )}
      </header>
      {children}
      {foot && <footer className="blk-foot">{foot}</footer>}
    </article>
  )
}
