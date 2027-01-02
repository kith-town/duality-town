/**
 * What every page of the wizard stands in, on the light half: its name and a line of rule over its
 * list, or one entry of that list read in full in its place, and under both a bar that stays at the
 * foot of the window: the way back, what is still to choose, and what comes next.
 */
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef
} from 'react'
import { type Character, type Derived, derive } from './character'
import { ImportNotes } from './DemiplaneImport'
import type { Page as CitedPage } from './data'
import { Md } from './marks'
import { Note } from './Note'
import { StillHere, useGoToGap } from './StillToChoose'
import { href } from './store'
import { focusSoon, type Peek } from './usePeek'
import { NARROW } from './useStep'
import { summary } from './WizardSide'
import { gaps, PAGE_LABEL, type Page } from './wizardPages'

export type Change = (change: (c: Character) => Character) => void
export type StepProps = { c: Character; d: Derived; set: Change }

/** What every page needs from the wizard around it. */
export type FrameCtx = {
  page: Page
  prev: Page | undefined
  next: Page | undefined
  c: Character
  set: Change
  notes: { step: string; title: string; text: string }[]
  /** True once the player has moved between pages: a new page then takes the focus. */
  moved: boolean
  /** Whether the lists have their rules in full. */
  full: boolean
  setFull: (full: boolean) => void
  /** Make a change and say what else it cost, with a way back. */
  act: (
    change: (c: Character) => Character,
    say?: (before: Character, after: Character) => string | null,
    /** Fields an Undo leaves as the change made them. */
    keep?: (keyof Character)[]
  ) => void
}
export const Frame = createContext<FrameCtx | null>(null)

/** An entry of a page's list, read in full. */
export type Entry = {
  name: string
  /** What sort of thing it is, for the note on its name, with where the SRD has it. */
  kind: string
  page?: CitedPage | undefined
  href?: string | undefined
  /** Chosen already, or being read before choosing. */
  chosen: boolean
  /** Takes it; without it, it cannot be taken now. */
  choose?: { label: string; run: () => void } | undefined
  body: ReactNode
}

export function PageFrame({
  title,
  rule,
  tools,
  entry,
  aside,
  peek,
  children
}: {
  title: string
  rule: ReactNode
  tools?: ReactNode
  /** The entry a row opened, in place of the list; none for one since deleted. */
  entry?: Entry | null | undefined
  /** What the page has to say beyond its list, under it. */
  aside?: ReactNode
  peek?: Peek
  children: ReactNode
}) {
  const f = useContext(Frame)
  const main = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const moved = f?.moved
  useEffect(() => {
    if (moved) heading.current?.focus({ preventScroll: true })
  }, [moved])
  const viewing = !!entry && !!peek?.peek
  const shut = peek?.now
  const from = peek?.from
  const was = useRef(false)
  // An entry opens at its top; the list comes back where it was left.
  useLayoutEffect(() => {
    const el = main.current
    if (viewing && el) {
      const top = el.getBoundingClientRect().top + window.scrollY
      if (window.scrollY > top || window.matchMedia(NARROW).matches)
        window.scrollTo({ top, behavior: 'instant' })
      focusSoon(heading.current)
    } else if (was.current && from) {
      window.scrollTo({ top: from.current.win, behavior: 'instant' })
      const row = [...(el?.querySelectorAll<HTMLElement>('.mx-row') ?? [])].find(
        x => x.dataset.id === from.current.id
      )
      focusSoon(row?.querySelector<HTMLElement>('button.mx-pick'))
    }
    was.current = viewing
  }, [viewing, from])
  useEffect(() => {
    if (!viewing) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && shut?.(null)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [viewing, shut])
  // The button that takes an entry goes once it is taken, so the keyboard is handed to the way on.
  const on = useRef<HTMLElement | null>(null)
  const toGap = useGoToGap(f?.c as Character, f?.page, peek)
  const read = viewing ? entry.name : null
  const chosen = entry?.chosen ? read : null
  const reading = useRef<string | null>(null)
  useEffect(() => {
    if (chosen && reading.current === chosen && document.activeElement === document.body)
      on.current?.focus({ preventScroll: true })
    reading.current = read
  }, [chosen, read])
  if (!f) return null
  const name = viewing ? entry.name : title
  // Gold once this page has all it needs: the way on is then what comes next.
  const ready = gaps(f.c, f.next ? f.page : undefined).length === 0
  const left = gaps(f.c, f.page)
  /** The one thing left once an entry is taken, elsewhere on this page: that is what comes next. */
  const then = viewing && entry.chosen && left.length === 1 && left[0]?.at ? left[0] : null
  return (
    <section className="wz-main" aria-label={name} ref={main}>
      <div className="light-in">
        <ImportNotes c={f.c} set={f.set} />
        <header className="wz-head">
          <h2 ref={heading} tabIndex={-1}>
            {viewing ? (
              <Note title={name} text={`${entry.kind}.`} page={entry.page} href={entry.href}>
                {name}
              </Note>
            ) : (
              name
            )}
          </h2>
          {!viewing && (
            <>
              {tools && <div className="wz-tools">{tools}</div>}
              <p>{rule}</p>
            </>
          )}
        </header>
        <div
          key={viewing ? `view:${peek?.peek}` : 'list'}
          className={viewing ? 'wz-scroll wz-reading' : 'wz-scroll'}
        >
          {viewing ? (
            entry.body
          ) : (
            <>
              {children}
              {(aside || f.notes.length > 0) && (
                <div className="wz-aside">
                  {aside}
                  {f.notes.map(note => (
                    <details key={note.step} className="wz-srd">
                      <summary>From the SRD: {note.title}</summary>
                      <Md text={note.text} />
                    </details>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <div className="wz-foot">
        <nav className="wz-nav" aria-label="Pages">
          {viewing ? (
            <button type="button" className="btn ghost" onClick={() => shut?.(null)}>
              <span>
                ‹ Back<span className="long"> to the list</span>
              </span>
            </button>
          ) : f.prev ? (
            <a className="btn ghost" href={href.build(f.c.id, f.prev)}>
              <span>
                ‹
                <span className="short" aria-hidden="true">
                  {' '}
                  Back
                </span>
                <span className="long"> {PAGE_LABEL[f.prev]}</span>
              </span>
            </a>
          ) : (
            <span />
          )}
          {/* Reading an entry not taken yet, its own button says what to do. */}
          {then || (viewing && !entry.chosen) ? (
            <span />
          ) : (
            <StillHere left={left} reading={viewing} go={toGap} />
          )}
          <span className="wz-on">
            {viewing && entry.choose && (
              <button type="button" className="btn" onClick={entry.choose.run}>
                {entry.choose.label}
              </button>
            )}
            {viewing && entry.chosen && (
              <span className="wz-chosen" role="status">
                {left.length > 0
                  ? `${entry.name} chosen`
                  : `${summary(f.page, f.c, derive(f.c)) || entry.name} ✓`}
              </span>
            )}
            {then && (
              <button
                ref={el => {
                  on.current = el
                }}
                type="button"
                className="btn"
                onClick={() => toGap(then)}
              >
                Choose a {then.what}
              </button>
            )}
            {(!viewing || entry.chosen) && !then && (
              <a
                ref={el => {
                  on.current = el
                }}
                className={ready ? 'btn' : 'btn ghost'}
                href={f.next ? href.build(f.c.id, f.next) : href.sheet(f.c.id)}
              >
                {f.next ? PAGE_LABEL[f.next] : 'Open sheet'}&nbsp;›
              </a>
            )}
          </span>
        </nav>
      </div>
    </section>
  )
}

/** Rules in the lists short or in full: one choice for every page, kept in this browser. */
export function Density() {
  const f = useContext(Frame)
  if (!f) return null
  return (
    <button
      type="button"
      className="facet"
      aria-pressed={f.full}
      onClick={() => f.setFull(!f.full)}
    >
      Full text
    </button>
  )
}
