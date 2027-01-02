/**
 * A card to cut out and keep at the table: the sheet's own block (Block.tsx) at the size of a
 * poker card. Its name, what sort of thing it is, the number it is looked up for, its rules and
 * its SRD page. One with a lot of text is drawn smaller until it fits.
 */
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef } from 'react'
import type { Page } from './data'
import { DomainIcon } from './marks'
import { citePage, Playtest } from './Playtest'

/** The largest and smallest a card's contents are drawn, as a share of the sheet's size. */
const LARGEST = 0.95
const SMALLEST = 0.42

export function PrintCard({
  name,
  sort,
  color,
  domains,
  figure,
  page,
  children
}: {
  name: string
  /** What sort of thing it is: "Level 2 Codex grimoire". */
  sort: string
  /** The colour of what it belongs to: a domain's. Without one it is a plain tint. */
  color?: string
  domains?: string[]
  /** The number it is looked up for, over what it is. */
  figure?: { num: ReactNode; name: string }
  page?: Page | undefined
  children: ReactNode
}) {
  const box = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    let s = LARGEST
    el.style.setProperty('--s', String(s))
    while (s > SMALLEST && el.scrollHeight > el.clientHeight + 1) {
      s = Math.round((s - 0.02) * 100) / 100
      el.style.setProperty('--s', String(s))
    }
  })
  return (
    <div className="pp">
      <article
        className="pp-card blk"
        ref={box}
        style={color ? ({ '--t': color } as CSSProperties) : undefined}
        data-tint={color ? '' : undefined}
      >
        <header className="pp-head">
          <h2>{name}</h2>
          <p className="says">
            {domains?.map(x => (
              <DomainIcon key={x} domain={x} />
            ))}
            {sort} {typeof page === 'string' && <Playtest />}
          </p>
          {figure && (
            <div className="figure">
              <span className="num">{figure.num}</span>
              <small>{figure.name}</small>
            </div>
          )}
        </header>
        <div className="pp-rules">{children}</div>
        <footer className="compat-mark">
          {page ? `${citePage(page, 'SRD p.')}. ` : ''}Daggerheart™ Compatible. Terms at
          Daggerheart.com.
        </footer>
      </article>
    </div>
  )
}
