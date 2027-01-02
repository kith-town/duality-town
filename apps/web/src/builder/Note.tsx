/**
 * A word or a number that explains itself. It carries a dotted underline, and a note opens beside it
 * on hover or on a press, which reads it out too. The note holds what a player needs only now
 * and then: the sum behind a number, the rule in a sentence, the SRD page.
 */

import { say } from 'kithtown/ui/say'
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState
} from 'react'
import type { Page } from './data'
import { citePage } from './Playtest'

/** Shuts the note that is open: there is only ever one. */
let shutOther: (() => void) | null = null

const GAP = 8
const EDGE = 12

/** Puts the note under what it explains, or above it with no room below. False while that is out of the window. */
function place(note: HTMLElement, from: HTMLElement): boolean {
  const at = from.getClientRects()[0] ?? from.getBoundingClientRect()
  const { clientWidth, clientHeight } = document.documentElement
  const { offsetWidth: width, offsetHeight: height } = note
  const under = at.bottom + GAP
  const over = at.top - GAP - height
  const top = under + height > clientHeight - EDGE && over >= EDGE ? over : under
  const left = at.left + Math.min(at.width, 200) / 2 - width / 2
  note.style.left = `${Math.max(EDGE, Math.min(clientWidth - width - EDGE, left))}px`
  note.style.top = `${Math.max(EDGE, Math.min(clientHeight - height - EDGE, top))}px`
  return at.bottom >= 0 && at.top <= clientHeight
}

/** One line of a sum, "+2 Heritage" or "d8+1 Broadsword", with its number set apart. */
function SumLine({ line }: { line: string }) {
  const [, n, what] = line.match(/^([+−-]?(?:\d+|\d*d\d+(?:[+−-](?:\d*d)?\d+)*)) (.*)$/) ?? []
  return n ? (
    <li>
      <b>{n}</b> {what}
    </li>
  ) : (
    <li className="tell-line">{line}</li>
  )
}

export function Note({
  as: Tag = 'span',
  className = '',
  label,
  title,
  text,
  lines = [],
  total,
  page,
  href: to,
  more,
  acts,
  glance,
  children
}: {
  /** A heading keeps its own element, with the note opening from the words in it. */
  as?: 'span' | 'h2' | 'h3' | 'h4'
  className?: string
  /** What a bare number is, for a screen reader: "Evasion 11". */
  label?: string | undefined
  title: string
  text?: ReactNode
  /** The sum behind a number, a part to a line. */
  lines?: string[]
  total?: ReactNode
  /** The SRD page it comes from, linked to its page on this site. */
  page?: Page | undefined
  href?: string | undefined
  /** Under the words, and not read out with them: what is pressed in play. */
  more?: ReactNode
  /** Buttons that belong to the thing, used too seldom to stand on the sheet. */
  acts?: ReactNode
  /** Only the mouse opens it: it stands in a row that is itself pressed, to read the same in full. */
  glance?: boolean
  children: ReactNode
}) {
  const id = useId()
  const from = useRef<HTMLSpanElement>(null)
  const note = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  /** Pressed open: moving the mouse away leaves it. */
  const kept = useRef(false)
  /** How often it was pressed open: each time it is read out. */
  const [pressed, setPressed] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** What it explains has been in the window since it opened. */
  const seen = useRef(false)

  const shut = useCallback(() => {
    clearTimeout(timer.current)
    kept.current = false
    setOpen(false)
  }, [])
  const show = () => {
    clearTimeout(timer.current)
    if (shutOther !== shut) shutOther?.()
    shutOther = shut
    setOpen(true)
  }
  const toggle = () => {
    if (open && kept.current) return shut()
    show()
    kept.current = true
    setPressed(n => n + 1)
  }
  const soon = (then: () => void, ms: number) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(then, ms)
  }
  const leave = () => {
    if (!kept.current) soon(shut, 160)
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  useLayoutEffect(() => {
    const el = note.current
    if (!open || !el || !from.current) return
    el.showPopover()
    seen.current = place(el, from.current)
  }, [open])
  useEffect(() => {
    if (!pressed || !note.current) return
    const parts = note.current.querySelectorAll<HTMLElement>('.tell-text, .tell-sum li')
    say([...parts].map(x => x.innerText.replace(/\s+/g, ' ').trim()).join('. '))
  }, [pressed])

  useEffect(() => {
    if (!open) return
    const inside = (e: Event) =>
      e.target instanceof Node &&
      (note.current?.contains(e.target) || from.current?.contains(e.target))
    const away = (e: Event) => {
      if (!inside(e)) shut()
    }
    const byKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // The press closes the note alone, not the window or the entry it was opened from.
      e.preventDefault()
      if (note.current?.contains(document.activeElement)) {
        from.current?.focus()
      }
      shut()
    }
    // The keyboard scrolls what it reaches into view, so the note follows it rather than closing. A
    // quick press opens it before the scroll has arrived: only what was in view can leave it.
    const follow = () => {
      if (!note.current || !from.current) return shut()
      if (place(note.current, from.current)) seen.current = true
      else if (seen.current) shut()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    document.addEventListener('keydown', byKey)
    window.addEventListener('scroll', follow, { passive: true })
    window.addEventListener('resize', follow)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
      document.removeEventListener('keydown', byKey)
      window.removeEventListener('scroll', follow)
      window.removeEventListener('resize', follow)
    }
  }, [open, shut])

  const press = {
    role: 'button',
    tabIndex: 0,
    'aria-expanded': open,
    'aria-controls': open ? id : undefined,
    'aria-label': label,
    onClick: toggle,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      toggle()
    }
  }
  const trigger = (
    // A <button> would not open its note on a reader's sheet, which is a disabled fieldset.
    <span
      ref={from}
      className={Tag === 'span' ? `tell ${className}`.trim() : 'tell'}
      onPointerEnter={e => {
        if (e.pointerType === 'mouse') soon(show, glance ? 250 : 90)
      }}
      onPointerLeave={e => {
        if (e.pointerType === 'mouse') leave()
      }}
      // Pressing what it stands in is an answer to it.
      {...(glance ? { onClick: shut } : press)}
    >
      {children}
    </span>
  )

  return (
    <>
      {Tag === 'span' ? trigger : <Tag className={className || undefined}>{trigger}</Tag>}
      {open && (
        <div
          ref={note}
          id={id}
          className="tell-note"
          popover="manual"
          onPointerEnter={() => clearTimeout(timer.current)}
          onPointerLeave={e => {
            if (e.pointerType === 'mouse') leave()
          }}
        >
          <b className="tell-title">{title}</b>
          {text && <div className="tell-text">{text}</div>}
          {(lines.length > 0 || total !== undefined) && (
            <ul className="tell-sum">
              {lines.map(line => (
                <SumLine key={line} line={line} />
              ))}
              {total !== undefined && (
                <li className="tell-total">
                  <b>{total}</b> in all
                </li>
              )}
            </ul>
          )}
          {more}
          {(acts || page) && (
            <div className="tell-foot">
              {acts}
              {page && (to ? <a href={to}>{citePage(page)}</a> : <span>{citePage(page)}</span>)}
            </div>
          )}
        </div>
      )}
    </>
  )
}
