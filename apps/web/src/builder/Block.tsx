/**
 * One thing with rules to read: a domain card, a feature, a rule of the campaign's. It is a tint of
 * what it belongs to and nothing else: no line, no box in a box, no badges. Its name opens a note
 * with the rest (what sort of thing it is, its SRD page), which paper has in full beside the name.
 */
import type { ReactNode } from 'react'
import type { Figure } from '../lib/entry'
import type { Page } from './data'
import { Note } from './Note'
import { citePage, Playtest } from './Playtest'
import { tintOf } from './tint'

/** Rules text too long to keep whole on paper: about a third of a page in one of its columns. */
export const isLong = (text: string) => text.length > 600

export function Block({
  name,
  color,
  kind,
  figure,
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
  /** Under the name: what sort of thing it is. */
  kind?: string
  /** At the end of the name's line: the number it is chosen by. */
  figure?: Figure
  /** At the end of the name's line: what it comes from. */
  from?: ReactNode
  /** What the note on its name says. */
  note?: ReactNode
  /** What paper has beside the name, which has no notes. */
  paper?: string | undefined
  page?: Page | undefined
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
      {...tintOf(color)}
      data-long={long ? '' : undefined}
    >
      <header className="blk-head">
        <div className="blk-name">
          <Note as="h3" title={name} text={note} page={page} href={href} acts={acts}>
            {name}
          </Note>
          {typeof page === 'string' && <Playtest />}
          {kind && <p className="says">{kind}</p>}
        </div>
        {figure && (
          <span className="figure">
            <b className="num">{figure.value}</b> <span className="figure-name">{figure.name}</span>
          </span>
        )}
        {from && <span className="from">{from}</span>}
        {(paper || page) && (
          <span className="from print-only">
            {[paper, page && citePage(page, 'SRD p.')].filter(Boolean).join(', ')}
          </span>
        )}
      </header>
      {children}
      {foot && <footer className="blk-foot">{foot}</footer>}
    </article>
  )
}
