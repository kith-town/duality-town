/**
 * The character builder: the SRD's creation steps (SRD 2.0 p.4) as one working
 * surface that never moves under the pointer. Every choice is made in the same
 * selection matrix (`Matrix`): one row per option, its numbers in columns, one
 * click to take it. What a row means is read in the detail pane beside it, which
 * follows the pointer and keeps its size. A rail lists the pages with what was
 * chosen on each. Nothing is gated: any page can be opened in any order.
 */

import { Button } from 'kithtown/ui/react/button'
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  BASE_STRESS,
  type Character,
  classItems,
  type Derived,
  derive,
  POTIONS,
  type Potion,
  progress,
  REQUIRED_STEPS,
  START_CARDS,
  START_HOPE,
  type Stat,
  setClass,
  setPrimary,
  setSubclass,
  setTrait,
  setTransformation,
  sheetWeapon,
  signed,
  startCards,
  stepsDone,
  suggestTraits,
  TRAIT_POOL,
  TRAITS,
  type Trait,
  toggleCard,
  traitsLeft,
  UNARMED,
  UNARMORED,
} from './character'
import { ImportNotes } from './DemiplaneImport'
import {
  ANCESTRIES,
  ARMOR,
  type Armor,
  CLASSES,
  type Class,
  COMMUNITIES,
  DOMAIN_CARDS,
  DOMAIN_GLOSS,
  find,
  POTION_RULE,
  SUBCLASSES,
  TRANSFORMATIONS,
  WEAPONS,
  type Weapon,
} from './data'
import { Calc, cap, DomainIcon, HandCard, Mark, Md, PlayCard, working } from './marks'
import { Features, WeaponSlot } from './Sheet'
import { href, updateCharacter } from './store'

/** Pages the SRD asks for a choice on: every page but Transformation, Secondary and Story. */
const OPTIONAL: readonly string[] = ['transformation', 'secondary', 'story']

export type ExampleGroup = { group: string; items: string[] }
/** SRD text the page hands in: each creation step's own words, and each trait's. */
export type SrdNotes = { steps: Record<string, string>; traits: Record<string, string> }

export const TRAIT_VERBS: Record<Trait, string> = {
  agility: 'Sprint, Leap, Maneuver',
  strength: 'Lift, Smash, Grapple',
  finesse: 'Control, Hide, Tinker',
  instinct: 'Perceive, Sense, Navigate',
  presence: 'Charm, Perform, Deceive',
  knowledge: 'Recall, Analyze, Comprehend',
}

/* ---- Pages ---- */

/** The wizard's pages. Heritage and gear are SRD steps split into sub-pages. */
const PAGES = [
  'class',
  'ancestry',
  'community',
  'transformation',
  'traits',
  'primary',
  'secondary',
  'armor',
  'experiences',
  'cards',
  'story',
] as const
type Page = (typeof PAGES)[number]

const PAGE_LABEL: Record<Page, string> = {
  class: 'Class',
  ancestry: 'Ancestry',
  community: 'Community',
  transformation: 'Transformation',
  traits: 'Traits',
  primary: 'Primary',
  secondary: 'Secondary',
  armor: 'Armor and pack',
  experiences: 'Experiences',
  cards: 'Domain cards',
  story: 'Story',
}
/** The rail: the SRD's steps, some with the sub-pages they are split into. */
const RAIL: { label: string; pages: Page[] }[] = [
  { label: 'Class', pages: ['class'] },
  { label: 'Heritage', pages: ['ancestry', 'community', 'transformation'] },
  { label: 'Traits', pages: ['traits'] },
  { label: 'Gear', pages: ['primary', 'secondary', 'armor'] },
  { label: 'Experiences', pages: ['experiences'] },
  { label: 'Domain cards', pages: ['cards'] },
  { label: 'Story', pages: ['story'] },
]
/** Links made before the sub-pages existed. */
const OLD_PAGE: Record<string, Page> = { heritage: 'ancestry', gear: 'primary' }
/** The SRD creation step each page's rules come from. */
const SRD_STEP: Record<Page, string[]> = {
  class: ['1'],
  ancestry: ['2'],
  community: ['2'],
  transformation: [],
  traits: ['3'],
  primary: ['5'],
  secondary: ['5'],
  armor: ['5'],
  experiences: ['7'],
  cards: ['8'],
  story: ['6', '9'],
}

type Set = (change: (c: Character) => Character) => void
type StepProps = { c: Character; d: Derived; set: Set }

const twoHanded = (c: Character) => find.weapon(c.primary)?.burden === 'Two-Handed'
const noOffhand = (c: Character) => twoHanded(c) || c.primary === UNARMED

function pageDone(page: Page, c: Character): boolean {
  const cls = find.class(c.class)
  const p = progress(c)
  switch (page) {
    case 'class':
      return p.class
    case 'ancestry':
      return !!find.ancestry(c.ancestry)
    case 'community':
      return !!find.community(c.community)
    case 'transformation':
      // Optional: its mark fills once one is taken.
      return !!find.transformation(c.transformation)
    case 'primary':
      return !!find.weapon(c.primary) || (c.primary === UNARMED && cls?.slug === 'brawler')
    case 'secondary':
      // Optional: its mark fills once a weapon is in the off hand.
      return !!find.weapon(c.secondary)
    case 'armor':
      return (
        (!!find.armor(c.armor) || c.armor === UNARMORED) &&
        c.potion !== null &&
        c.classItem !== null
      )
    default:
      return p[page]
  }
}

function summary(page: Page, c: Character, d: Derived): string {
  switch (page) {
    case 'class':
      return [d.cls?.name, d.subclass?.name ?? (d.cls && 'no subclass yet')]
        .filter(Boolean)
        .join(' · ')
    case 'ancestry':
      return d.ancestryName
    case 'community':
      return d.community?.name ?? ''
    case 'transformation':
      return d.transformation?.name ?? 'None (optional)'
    case 'traits': {
      const left = traitsLeft(c).length
      if (left === TRAIT_POOL.length) return ''
      if (left) return `${left} left to assign`
      return TRAITS.filter((t) => (c.traits[t] ?? 0) > 0)
        .sort((a, b) => (c.traits[b] ?? 0) - (c.traits[a] ?? 0))
        .map((t) => `${signed(c.traits[t] ?? 0)} ${cap(t).slice(0, 3)}`)
        .join(' ')
    }
    case 'primary':
      return d.primary?.name ?? ''
    case 'secondary':
      return d.secondary?.name ?? (noOffhand(c) ? 'Hands full' : 'Nothing (optional)')
    case 'armor':
      return [
        d.armor?.name ?? (c.armor === UNARMORED ? 'Unarmored' : ''),
        c.potion && (c.potion === 'health' ? 'Health' : 'Stamina'),
        c.classItem !== null && 'item',
      ]
        .filter(Boolean)
        .join(', ')
    case 'experiences':
      return d.experiences.map((e) => e.name).join(', ')
    case 'cards':
      return c.cards
        .map((s) => find.card(s)?.name)
        .filter(Boolean)
        .join(', ')
    case 'story': {
      const n = [...c.background, ...c.connections].filter((a) => (a ?? '').trim()).length
      return n ? `${n} answered` : 'Optional'
    }
  }
}

/* ---- The detail pane's pointer ---- */

/**
 * Which row the detail pane shows. Resting the pointer on a row previews it
 * after a moment; while the pointer is travelling toward the pane the moment is
 * longer, so the rows crossed on the way do not take the pane over. Keyboard
 * focus and a row's info button preview at once.
 */
function usePeek() {
  const [peek, setPeek] = useState<string | null>(null)
  /** Where the index was scrolled to when a view opened, to come back to. */
  const from = useRef({ id: '', el: 0, win: 0 })
  return {
    peek,
    from,
    now(id: string | null) {
      if (id && !peek)
        from.current = {
          id,
          el: document.querySelector('.wz-scroll')?.scrollTop ?? 0,
          win: window.scrollY,
        }
      setPeek(id)
    },
  }
}
type Peek = ReturnType<typeof usePeek>

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const change = () => setOn(m.matches)
    change()
    m.addEventListener('change', change)
    return () => m.removeEventListener('change', change)
  }, [query])
  return on
}

const DENSE_KEY = 'duality.wizard.text'
/** Short or full rules text in the rows: one preference for every page, kept in this browser. */
function useDense(): [boolean, (dense: boolean) => void] {
  const [dense, setDense] = useState(() => {
    try {
      return localStorage.getItem(DENSE_KEY) !== 'full'
    } catch {
      return true
    }
  })
  return [
    dense,
    (next) => {
      setDense(next)
      try {
        localStorage.setItem(DENSE_KEY, next ? 'short' : 'full')
      } catch {
        // Storage is blocked: the choice lasts for this visit.
      }
    },
  ]
}

/** What every page needs from the builder around it. */
type FrameCtx = {
  prev: Page | undefined
  next: Page | undefined
  id: string
  sheetHref: string
  navSum: string
  notes: { step: string; title: string; text: string }[]
  /** True once the player has moved between pages: a new page then takes the focus. */
  moved: boolean
  dense: boolean
  setDense: (dense: boolean) => void
  /** Make a change and say what else it cost, with a way back. */
  say: (text: string) => void
  act: (
    change: (c: Character) => Character,
    say: (before: Character, after: Character) => string | null,
  ) => void
}
const Frame = createContext<FrameCtx | null>(null)

/** A line over the page: what a change cost, with the fields to put back. */
type Notice = { text: string; undo?: Partial<Character> }

type Inspect = {
  /** "Class", "Ancestry": the kind of thing shown. */
  kind: string
  /** The name of the thing being read. */
  title?: string
  /** Chosen already, or being read before choosing. */
  status?: 'chosen' | 'preview'
  body: ReactNode
  /** Take the thing being read. */
  choose?: { label: string; run: () => void }
}

/** The entry being read: whether it can be taken, and how. */
const Choice = createContext<Pick<Inspect, 'choose' | 'status'>>({})

/** Select, or Selected, for the entry being read: it sits in that entry's card, with the rest of it. */
function Chooser() {
  const { choose, status } = useContext(Choice)
  if (choose)
    return (
      <Button native>
        <button type="button" className="btn wz-select" onClick={choose.run}>
          {choose.label}
        </button>
      </Button>
    )
  if (status === 'chosen')
    return (
      <span className="btn wz-select on" role="status">
        Selected ✓
      </span>
    )
  return null
}

/**
 * A page is one thing to look at: its index (a title, a line of rule and the
 * list, which scrolls on its own), or one entry of that list read in full, with
 * Select and the way back. Back and Next keep their place under both.
 */
function PageFrame({
  title,
  rule,
  tools,
  insp,
  aside,
  peek,
  children,
}: {
  title: string
  rule: ReactNode
  tools?: ReactNode
  /** The entry a row opens, read in full in place of the index. */
  insp?: Inspect
  /** What the page has to say beyond its list, set under it. */
  aside?: ReactNode
  peek?: Peek
  children: ReactNode
}) {
  const f = useContext(Frame)
  const heading = useRef<HTMLHeadingElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const moved = f?.moved
  useEffect(() => {
    if (moved) heading.current?.focus({ preventScroll: true })
  }, [moved])
  const viewing = !!insp && !!peek?.peek
  const shut = peek?.now
  const from = peek?.from
  const was = useRef(false)
  // A view opens at its top with the way back in reach; the index comes back where it was left.
  useLayoutEffect(() => {
    const el = scroll.current
    if (viewing) {
      if (el) el.scrollTop = 0
      const top = (el?.getBoundingClientRect().top ?? 0) + window.scrollY
      if (window.scrollY > top) window.scrollTo(0, Math.max(0, top - 120))
      back.current?.focus({ preventScroll: true })
    } else if (was.current && from) {
      if (el) el.scrollTop = from.current.el
      window.scrollTo(0, from.current.win)
      const row = [...(el?.querySelectorAll<HTMLElement>('.mx-row') ?? [])].find(
        (x) => x.dataset.id === from.current.id,
      )
      row?.querySelector<HTMLElement>('button.mx-pick')?.focus({ preventScroll: true })
    }
    was.current = viewing
  }, [viewing, from])
  useEffect(() => {
    if (!viewing) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && shut?.(null)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [viewing, shut])
  if (!f) return null
  // The title keeps its place whether the index or one entry is shown; only what is under it changes.
  return (
    <div className="wz-work">
      <section className="wz-main" aria-label={viewing ? (insp.title ?? insp.kind) : title}>
        <header className="wz-head">
          <h2 ref={heading} tabIndex={-1}>
            {title}
          </h2>
          {viewing ? (
            <Button native variant="quiet">
              <button
                type="button"
                className="btn ghost wz-back"
                ref={back}
                onClick={() => shut?.(null)}
              >
                ‹ Back<span className="long">to the list</span>
              </button>
            </Button>
          ) : (
            <>
              <p className="wz-rule">{rule}</p>
              {tools && <div className="wz-tools">{tools}</div>}
            </>
          )}
        </header>
        <div
          key={viewing ? `view:${peek?.peek}` : 'index'}
          className={viewing ? 'wz-scroll wz-reading' : 'wz-scroll'}
          ref={scroll}
        >
          {viewing ? (
            <Choice.Provider value={{ choose: insp.choose, status: insp.status }}>
              <div className="wz-view-body">{insp.body}</div>
            </Choice.Provider>
          ) : (
            <>
              <div className="wz-lead">
                <p>{rule}</p>
                {tools && <div className="wz-tools">{tools}</div>}
              </div>
              {children}
              {(aside || f.notes.length > 0) && (
                <div className="wz-aside">
                  {aside}
                  {f.notes.map((note) => (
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
      </section>
      <nav className="wz-nav" aria-label="Pages">
        {f.prev ? (
          <a className="btn ghost" href={href.build(f.id, f.prev)}>
            ‹ <span className="wz-nav-word">{PAGE_LABEL[f.prev]}</span>
          </a>
        ) : (
          <span className="wz-nav-gap" />
        )}
        <span className="wz-nav-sum">{f.navSum}</span>
        {f.next ? (
          <a className="btn" href={href.build(f.id, f.next)}>
            {PAGE_LABEL[f.next]} ›
          </a>
        ) : (
          <a className="btn" href={f.sheetHref}>
            Open sheet ›
          </a>
        )}
      </nav>
    </div>
  )
}

/* ---- The selection matrix ---- */

type Col = {
  head: ReactNode
  /** How the cell is set: a number, running text, or a cell that is itself a choice. */
  kind?: 'num' | 'text' | 'cell' | 'tag'
  /** What the cell's value is, said before it: heard by a screen reader, shown on a phone. */
  label?: string
  /** Show the label on a phone, where the heading row is gone. */
  show?: boolean
}
type Row = {
  id: string
  /** Read by a screen reader and by the info button. */
  label: string
  /** Taken, or half taken (a class with no subclass yet, one feature of an ancestry). */
  state?: 'on' | 'part'
  disabled?: boolean
  /** What sits where the mark would be, on a row that is not itself a choice. */
  lead?: ReactNode
  onPick?: () => void
  /** Chosen where it stands: the row says all there is to read. */
  direct?: boolean
  /** The name cell first, then one per column after it. */
  cells: ReactNode[]
}

const STOPS = 'button.mx-pick:not(:disabled), button.mx-cell:not(:disabled)'
/** The same, with the info button where it shows: the keyboard's way to a row's details. */
const stopsOf = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>(STOPS)]

/**
 * The one selection matrix. A row is an option; its first cell is the button
 * that takes it (the whole row answers a click too), the rest are its numbers
 * and text in columns. Choosing changes a row's mark and tint, never its size.
 * To the keyboard it is one stop: the arrows move between rows and cells.
 */
function Matrix({
  label,
  name,
  cols,
  tpl,
  rows,
  peek,
  dense,
  lines = 1,
  note,
  className,
  plain,
}: {
  label: string
  /** The first column's heading. */
  name: ReactNode
  cols: Col[]
  /** grid-template-columns for the wide layout, name column first. */
  tpl: string
  rows: Row[]
  /** With it, a row opens to be read in full; without, a row is chosen where it stands. */
  peek?: Peek
  /** Short rules text in each row; off, text runs as long as it is. */
  dense?: boolean
  /** How many lines "short" is for this list. */
  lines?: 1 | 2
  /** A line under the heading row: why rows are closed, what else comes with them. */
  note?: ReactNode
  className?: string
  /** Rows that say everything themselves: no info button. */
  plain?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const act = (row: Row) => (peek && !plain && !row.direct ? () => peek.now(row.id) : row.onPick)
  const [tab, setTab] = useState<string | null>(null)
  const open = rows.filter((r) => !r.disabled)
  const home = open.find((r) => r.id === tab)?.id ?? open.find((r) => r.state)?.id ?? open[0]?.id
  // One tab stop: the row last focused, else the chosen row, else the first.
  useEffect(() => {
    const el = box.current
    if (!el) return
    for (const b of el.querySelectorAll<HTMLElement>(STOPS)) b.tabIndex = -1
    const row = [...el.querySelectorAll<HTMLElement>('.mx-row')].find((r) => r.dataset.id === home)
    const stop = row?.querySelector<HTMLElement>(STOPS)
    if (stop) stop.tabIndex = 0
  })
  const onKey = (e: React.KeyboardEvent) => {
    const at = e.target as HTMLElement
    if (!at.matches?.(STOPS)) return
    const row = at.closest<HTMLElement>('.mx-row')
    const area = at.closest('.wz-scroll') ?? box.current
    if (!row || !area) return
    const inRow = stopsOf(row)
    const col = inRow.indexOf(at)
    const allRows = [...area.querySelectorAll<HTMLElement>('.mx-row')].filter((r) =>
      r.querySelector(STOPS),
    )
    const y = allRows.indexOf(row)
    const go = (r: HTMLElement | undefined, x: number) => {
      const stops = r ? stopsOf(r) : []
      const to = stops[Math.max(0, Math.min(stops.length - 1, x))]
      if (!to) return
      e.preventDefault()
      to.focus()
    }
    if (e.key === 'ArrowDown') go(allRows[y + 1], col)
    else if (e.key === 'ArrowUp') go(allRows[y - 1], col)
    else if (e.key === 'ArrowRight') go(row, col + 1)
    else if (e.key === 'ArrowLeft') go(row, col - 1)
    else if (e.key === 'Home') go(allRows[0], 0)
    else if (e.key === 'End') go(allRows[allRows.length - 1], 0)
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a grid of rows
    <div
      ref={box}
      className={`mx${dense ? ` dense l${lines}` : ''}${className ? ` ${className}` : ''}`}
      style={{ '--cols': tpl } as React.CSSProperties}
      role="group"
      aria-label={`${label}. Arrow keys move between rows.`}
      onKeyDown={onKey}
      onFocus={(e) => {
        const id = (e.target as HTMLElement).closest<HTMLElement>('.mx-row')?.dataset.id
        if (id) setTab(id)
      }}
    >
      <div className="mx-head" aria-hidden="true">
        <span>{name}</span>
        {cols.map((col, i) => (
          <span key={i} className={col.kind ? `c-${col.kind}` : undefined}>
            {col.head}
          </span>
        ))}
      </div>
      {note && <div className="mx-note">{note}</div>}
      {rows.map((row) => (
        // biome-ignore lint/a11y/useKeyWithClickEvents: the name cell's button is the keyboard's way in
        // biome-ignore lint/a11y/noStaticElementInteractions: the row only widens that button's target
        <div
          key={row.id}
          data-id={row.id}
          className={`mx-row${row.state ? ` ${row.state}` : ''}${row.disabled ? ' off' : ''}${
            row.onPick ? ' pickable' : ''
          }${row.onPick && peek && !plain && !row.direct ? ' opens' : ''}`}
          onClick={row.disabled ? undefined : act(row)}
        >
          <div className="mx-c c-name">
            {row.onPick ? (
              <Button native>
                <button
                  type="button"
                  className="mx-pick"
                  aria-pressed={row.state === 'on' ? true : row.state === 'part' ? 'mixed' : false}
                  aria-disabled={row.disabled}
                  disabled={row.disabled}
                  onClick={(e) => {
                    e.stopPropagation()
                    act(row)?.()
                  }}
                >
                  <Mark kind="hope" on={!!row.state} />
                  <span className="mx-name">{row.cells[0]}</span>
                </button>
              </Button>
            ) : (
              <span className="mx-pick">
                {row.lead}
                <span className="mx-name">{row.cells[0]}</span>
              </span>
            )}
          </div>
          {cols.map((col, i) => (
            <div key={i} className={`mx-c${col.kind ? ` c-${col.kind}` : ''}`}>
              {col.label && <span className={col.show ? 'mx-l show' : 'mx-l'}>{col.label} </span>}
              {row.cells[i + 1]}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

/** A cell that is a choice of its own: a subclass, one feature of an ancestry, a trait's value. */
function CellPick({
  on,
  disabled,
  label,
  onPick,
  className,
  children,
}: {
  on: boolean
  disabled?: boolean
  label?: string
  onPick: () => void
  className?: string
  children: ReactNode
}) {
  return (
    <Button native>
      <button
        type="button"
        className={`mx-cell${className ? ` ${className}` : ''}`}
        aria-pressed={on}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation()
          onPick()
        }}
      >
        {label && <span className="sr">{label}: </span>}
        {children}
      </button>
    </Button>
  )
}

/** A feature in a cell: its name, then its rule. */
function Rule({ f }: { f: { name: string; text: string } | null | undefined }) {
  if (!f) return null
  return (
    <span className="mx-text">
      <b>{f.name}.</b>{' '}
      <span className="mx-rule">
        <Md inline text={flat(f.text)} />
      </span>
    </span>
  )
}
/** Rules text on one line: paragraphs run on, list items are parted by a dot. */
const flat = (text: string) => text.replace(/\n\s*[-*] /g, ' • ').replace(/\n+/g, ' ')

/** Short or full rules text, for every list at once. */
function Density() {
  const f = useContext(Frame)
  if (!f) return null
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot sit inline in the toolbar
    <span className="facets" role="group" aria-label="Rules text in the rows">
      <Button native>
        <button
          type="button"
          className="facet"
          aria-pressed={f.dense}
          onClick={() => f.setDense(true)}
        >
          Short
        </button>
      </Button>
      <Button native>
        <button
          type="button"
          className="facet"
          aria-pressed={!f.dense}
          onClick={() => f.setDense(false)}
        >
          Full text
        </button>
      </Button>
    </span>
  )
}

/* ---- The builder ---- */

export default function Builder({
  c,
  step: rawStep,
  examples,
  notes,
}: {
  c: Character
  step: string | undefined
  examples: ExampleGroup[]
  notes?: SrdNotes
}) {
  const d = derive(c)
  const page: Page = PAGES.find((s) => s === rawStep) ?? OLD_PAGE[rawStep ?? ''] ?? 'class'
  const set: Set = (change) => updateCharacter(c.id, change)
  const at = PAGES.indexOf(page)
  // A primary that takes both hands leaves the Secondary page with nothing to choose.
  const skip = (p: Page | undefined, dir: 1 | -1): Page | undefined =>
    p === 'secondary' && noOffhand(c) ? PAGES[PAGES.indexOf(p) + dir] : p
  const props = { c, d, set }
  const [dense, setDense] = useDense()
  const [toast, setToast] = useState<Notice | null>(null)
  const first = useRef(page)
  const [moved, setMoved] = useState(false)

  // The work area fills the window below the site's header, so only it scrolls.
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const measure = () =>
      el.style.setProperty('--wz-top', `${el.getBoundingClientRect().top + window.scrollY}px`)
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  const rail = useRef<HTMLElement>(null)
  // A new page starts shut, said and at its top; the strip of pages keeps the current one in view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the page changes
  useEffect(() => {
    if (page !== first.current) setMoved(true)
    const el = rail.current?.querySelector<HTMLElement>('[aria-current]')
    const strip = rail.current
    if (el && strip && strip.scrollWidth > strip.clientWidth)
      strip.scrollLeft = el.offsetLeft - (strip.clientWidth - el.offsetWidth) / 2
    const top = root.current
    if (page !== first.current && top && top.getBoundingClientRect().top < 0)
      top.scrollIntoView({ block: 'start' })
    first.current = '' as Page
  }, [page])
  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 30000)
    return () => window.clearTimeout(t)
  }, [toast])

  // One count everywhere (the roster, the sheet, here): the SRD's six steps, Story left out.
  const done = stepsDone(c)
  const frame: FrameCtx = {
    prev: skip(PAGES[at - 1], -1),
    next: skip(PAGES[at + 1], 1),
    id: c.id,
    sheetHref: href.sheet(c.id),
    navSum: summary(page, c, d) || 'Nothing chosen yet',
    notes: SRD_STEP[page].flatMap((n) => {
      const text = notes?.steps[n]
      return text
        ? [{ step: n, title: text.match(/^\*\*(.+?)\.?\*\*/)?.[1] ?? `Step ${n}`, text }]
        : []
    }),
    moved,
    dense,
    setDense,
    act: (change, say) => {
      let before: Character | undefined
      let after: Character | undefined
      updateCharacter(c.id, (x) => {
        before = x
        after = change(x)
        return after
      })
      if (!before || !after || before === after) return
      const was = before as unknown as Record<string, unknown>
      const now = after as unknown as Record<string, unknown>
      const changed = Object.keys(was).filter((k) => k !== 'updatedAt' && was[k] !== now[k])
      const text = say(before, after)
      if (text) {
        // Undo puts back only what this change touched, so later edits elsewhere stand.
        setToast({ text, undo: Object.fromEntries(changed.map((k) => [k, was[k]])) })
      } else {
        // A newer change to the same fields makes the old way back wrong.
        setToast((t) => (t?.undo && changed.some((k) => k in (t.undo ?? {})) ? null : t))
      }
    },
    say: (text) => setToast({ text }),
  }

  return (
    <div className="bld wz" ref={root}>
      <h1 className="wz-title">
        {done === REQUIRED_STEPS.length ? 'Edit character' : 'New character'}
      </h1>
      <Top c={c} d={d} set={set} done={done} of={REQUIRED_STEPS.length} />
      <ImportNotes c={c} set={set} />
      <div className="wz-body">
        <nav className="wz-rail" aria-label="Creation steps" ref={rail}>
          {RAIL.map((group, i) => (
            <div
              key={group.label}
              className={`wz-rail-group${group.pages.length > 1 ? ' split' : ''}`}
            >
              {group.pages.length > 1 && (
                <span className="wz-rail-over">
                  <span className="wz-rail-n">{i + 1}</span>
                  {group.label}
                </span>
              )}
              {group.pages.map((p) => (
                <a
                  key={p}
                  href={href.build(c.id, p)}
                  className="wz-rail-step"
                  aria-current={p === page ? 'step' : undefined}
                >
                  <Mark kind="hope" on={pageDone(p, c)} />
                  <span className="wz-rail-text">
                    <span className="wz-rail-label">
                      {group.pages.length === 1 && <span className="wz-rail-n">{i + 1}</span>}
                      {group.pages.length === 1 ? group.label : PAGE_LABEL[p]}
                    </span>
                    <span className="wz-rail-sum">{summary(p, c, d) || '—'}</span>
                  </span>
                </a>
              ))}
            </div>
          ))}
        </nav>
        <Frame.Provider value={frame}>
          {page === 'class' && <ClassStep {...props} />}
          {page === 'ancestry' && <AncestryStep {...props} />}
          {page === 'community' && <CommunityStep {...props} />}
          {page === 'transformation' && <TransformationStep {...props} />}
          {page === 'traits' && <TraitsStep {...props} traitNotes={notes?.traits ?? {}} />}
          {page === 'primary' && <WeaponStep {...props} slot="primary" />}
          {page === 'secondary' && <WeaponStep {...props} slot="secondary" />}
          {page === 'armor' && <ArmorStep {...props} />}
          {page === 'experiences' && <ExperiencesStep {...props} examples={examples} />}
          {page === 'cards' && <CardsStep {...props} />}
          {page === 'story' && <StoryStep {...props} />}
        </Frame.Provider>
      </div>
      <div className={toast ? 'wz-toast' : 'wz-toast empty'} role="status">
        {toast && (
          <>
            <span>{toast.text}</span>
            {toast.undo && (
              <Button native size="sm">
                <button
                  type="button"
                  className="mini"
                  onClick={() => {
                    const fields = toast.undo
                    updateCharacter(c.id, (x) => ({ ...x, ...fields }))
                    setToast(null)
                  }}
                >
                  Undo
                </button>
              </Button>
            )}
            <Button native>
              <button
                type="button"
                className="wz-toast-x"
                aria-label="Dismiss"
                onClick={() => setToast(null)}
              >
                ×
              </button>
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

/**
 * One band: who the character is, then the numbers the choices so far add up
 * to. Each number keeps its cell whatever it reads, and shows its working.
 */
function Top({ c, d, set, done, of }: StepProps & { done: number; of: number }) {
  const cell = (label: string, short: string, stat: Stat | null) => (
    <div className="wz-stat">
      <span className="wz-stat-label">
        <span className="long">{label}</span>
        <span className="short" aria-hidden="true">
          {short}
        </span>
      </span>
      <Calc className="wz-stat-num" lines={working(stat)} total={stat?.value}>
        {stat?.value ?? '–'}
      </Calc>
    </div>
  )
  const armored = !!d.armor || c.armor === UNARMORED
  return (
    <div className="wz-top">
      <a className="back" href={href.roster} aria-label="All characters">
        ‹
      </a>
      <input
        className="wz-name"
        value={c.name}
        placeholder="Name"
        aria-label="Character name"
        onChange={(e) => set((x) => ({ ...x, name: e.target.value }))}
      />
      <input
        className="wz-pronouns"
        value={c.pronouns}
        placeholder="Pronouns"
        aria-label="Pronouns"
        onChange={(e) => set((x) => ({ ...x, pronouns: e.target.value }))}
      />
      <div className="wz-stats">
        {cell('Evasion', 'Eva', d.evasion)}
        {cell('Armor', 'Arm', armored ? d.armorScore : null)}
        {cell('Major', 'Maj', armored ? d.major : null)}
        {cell('Severe', 'Sev', armored ? d.severe : null)}
        {cell('Hit Points', 'HP', d.hp)}
        {cell('Stress', 'Stress', d.stress)}
        <div className="wz-stat wz-domains">
          <span className="wz-stat-label">Domains</span>
          <span className="wz-stat-num">
            {d.cls ? d.cls.domains.map((x) => <DomainIcon key={x} domain={x} />) : '–'}
          </span>
        </div>
      </div>
      <span className="wz-progress" title={`${done} of ${of} steps done`}>
        {done}/{of}
        <span className="sr"> steps done</span>
      </span>
      <a className="btn on-plum" href={href.sheet(c.id)}>
        <span className="long">Open sheet</span>
        <span className="short">Sheet</span>
      </a>
    </div>
  )
}

/** A short table of what a pick sets, at the top of the detail pane. */
function Sets({ items, text }: { items: [string, ReactNode][]; text?: boolean }) {
  return (
    <dl className={text ? 'wz-sets text' : 'wz-sets'}>
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/* ---- 1 Class and subclass ---- */

/** What a change of class takes with it, in words. */
function classCost(before: Character, after: Character): string | null {
  if (before.class === after.class || !before.class) return null
  const answers = [...before.background, ...before.connections].filter((a) =>
    (a ?? '').trim(),
  ).length
  const lost = [
    before.levels.length > 0 && plural(before.levels.length, 'level'),
    before.cards.length > after.cards.length &&
      plural(before.cards.length - after.cards.length, 'domain card'),
    before.classItem !== null && 'the class item',
    answers > 0 && plural(answers, 'story answer'),
  ].filter(Boolean)
  if (!lost.length) return null
  return `Now ${find.class(after.class)?.name}. Left behind with the old class: ${lost.join(', ')}.`
}

function ClassStep({ c, d, set: _set }: StepProps) {
  const f = useContext(Frame)
  const pk = usePeek()
  const [asking, setAsking] = useState<string | null>(null)
  const cls = find.class(pk.peek)
  /** Take a class, and with it a subclass when one was clicked. */
  const take = (slug: string, subclass?: string) => {
    if (c.levels.length > 0 && c.class !== slug && asking !== slug) return setAsking(slug)
    setAsking(null)
    f?.act((x) => {
      const next = setClass(x, slug)
      return subclass && next.subclass !== subclass ? setSubclass(next, subclass) : next
    }, classCost)
  }

  const rows: Row[] = CLASSES.map((k) => {
    const subs = SUBCLASSES.filter((s) => s.class === k.slug)
    const mine = c.class === k.slug
    const feats = `${k.hopeFeature.name} · ${k.classFeatures.map((x) => x.name).join(' · ')}`
    return {
      id: k.slug,
      label: k.name,
      state: mine ? (c.subclass ? 'on' : 'part') : undefined,
      onPick: () => pk.now(k.slug),
      cells: [
        <>
          {k.name}
          <small title={feats}>{feats}</small>
        </>,
        <span className="mx-domains">
          {k.domains.map((x) => (
            <DomainIcon key={x} domain={x} />
          ))}
          <span>{k.domains.map(cap).join(' & ')}</span>
        </span>,
        k.startingEvasion,
        k.startingHitPoints,
        ...subs.map((s) => (
          <span
            key={s.slug}
            className={mine && c.subclass === s.slug ? 'wz-subcell on' : 'wz-subcell'}
          >
            <span className="mx-cell-name" title={s.name}>
              {s.name}
            </span>
            <small>
              {s.spellcastTrait ? `Spellcast ${cap(s.spellcastTrait)}` : 'No Spellcast'}
            </small>
          </span>
        )),
      ],
    }
  })

  const subs = SUBCLASSES.filter((s) => s.class === cls?.slug)
  const chosen = !!cls && cls.slug === c.class
  const atStake =
    !chosen && (c.cards.length > 0 || c.classItem !== null || c.background.some((a) => a?.trim()))
  return (
    <PageFrame
      title="Class and subclass"
      rule="A class sets your domains, Evasion and Hit Points. Open one to read it in full and select it."
      peek={pk}
      insp={
        cls && {
          kind: `Class · ${cls.domains.map(cap).join(' and ')}`,
          title: cls.name,
          status: chosen ? 'chosen' : 'preview',
          choose: chosen
            ? undefined
            : {
                label: asking === cls.slug ? 'Confirm' : 'Select',
                run: () => take(cls.slug),
              },
          body: (
            <div className="wz-view">
              <section className="wz-about">
                <h2 className="wz-sub">About the {cls.name}</h2>
                <p>{cls.description}</p>
              </section>
              <ClassCard
                cls={cls}
                note={
                  (c.levels.length > 0 && !chosen) || (atStake && c.class) ? (
                    <>
                      {c.levels.length > 0 && !chosen && (
                        <p className="notice inline" role="status">
                          {asking
                            ? 'Select again to confirm: every level above 1 and its cards will be lost.'
                            : `This character is level ${d.level}. A different class takes them back to level 1.`}
                        </p>
                      )}
                      {atStake && c.class && (
                        <p className="wz-warn">
                          Changing class leaves behind your class item, your story answers and any
                          domain card the {cls.name} cannot use. You can undo it.
                        </p>
                      )}
                    </>
                  ) : undefined
                }
                side={
                  <>
                    <Sets
                      items={[
                        ['Evasion', cls.startingEvasion],
                        ['Hit Points', cls.startingHitPoints],
                        ['Stress', BASE_STRESS],
                        ['Hope', START_HOPE],
                      ]}
                    />
                    <h4 className="wz-sub">
                      Domains <small>where your cards come from</small>
                    </h4>
                    {cls.domains.map((x) => (
                      <p key={x} className="wz-prose wz-domain">
                        <DomainIcon domain={x} /> <Md inline text={DOMAIN_GLOSS[x] ?? cap(x)} />
                      </p>
                    ))}
                  </>
                }
                foot={<Chooser />}
              />
              <h2 className="wz-sub wz-subs-head">
                Subclass <small>choose one</small>
              </h2>
              {subs.map((s) => {
                const on = chosen && c.subclass === s.slug
                return (
                  <PlayCard
                    key={s.slug}
                    color={`var(--domain-${cls.domains[0]})`}
                    color2={`var(--domain-${cls.domains[1] ?? cls.domains[0]})`}
                    banner={{ label: 'Stage', value: 'I' }}
                    name={s.name}
                    href={`/subclasses/${s.slug}/`}
                    type="Subclass · Foundation"
                    badge={
                      s.spellcastTrait ? (
                        <span className="wz-labelled">
                          <small>Spellcast</small>
                          {cap(s.spellcastTrait)}
                        </span>
                      ) : undefined
                    }
                    badgeTitle="Spellcast trait"
                    page={s.source.page}
                    on={on}
                    foot={
                      <Button native>
                        <button
                          type="button"
                          className={on ? 'mini on' : 'mini'}
                          aria-pressed={on}
                          onClick={() => take(cls.slug, s.slug)}
                        >
                          {on ? 'Selected ✓' : `Select ${s.name}`}
                        </button>
                      </Button>
                    }
                  >
                    <p className="flavour">{s.description}</p>
                    <Features list={s.foundation} />
                  </PlayCard>
                )
              })}
            </div>
          ),
        }
      }
    >
      <Matrix
        label="Classes"
        className="mx-class"
        name="Class"
        tpl="minmax(9rem, 1.1fr) 9.6rem 2.4rem 2.4rem minmax(8rem, 1fr) minmax(8rem, 1fr)"
        cols={[
          { head: 'Domains', kind: 'tag' },
          { head: 'Eva', kind: 'num', label: 'Evasion', show: true },
          { head: 'HP', kind: 'num', label: 'HP', show: true },
          { head: 'Subclass', kind: 'text' },
          { head: 'Subclass', kind: 'text' },
        ]}
        rows={rows}
        peek={pk}
      />
    </PageFrame>
  )
}

/** A class in full: its rules on the left, what it starts you with on the right, Select at its foot. */
function ClassCard({
  cls,
  side,
  note,
  foot,
}: {
  cls: Class
  side: ReactNode
  note?: ReactNode
  foot?: ReactNode
}) {
  return (
    <PlayCard
      className="wz-class-card"
      color={`var(--domain-${cls.domains[0]})`}
      color2={`var(--domain-${cls.domains[1] ?? cls.domains[0]})`}
      icons={cls.domains}
      name={cls.name}
      href={`/classes/${cls.slug}/`}
      type={`Class · ${cls.domains.map(cap).join(' and ')}`}
      page={cls.source.page}
      note={note}
      foot={foot}
    >
      <div className="wz-class-top">
        <div className="wz-view-col">
          <div className="hopebox">
            <span className="hopebox-label">
              <Mark kind="hope" on /> Hope feature
            </span>
            <Features list={[cls.hopeFeature]} />
          </div>
          <Features list={cls.classFeatures} />
          <p className="item-line">
            <b>Class item.</b> {cls.classItems}.
          </p>
        </div>
        <div className="wz-view-col wz-class-side">{side}</div>
      </div>
    </PlayCard>
  )
}

/* ---- 2 Heritage: ancestry, then community ---- */

function AncestryStep({ c, d, set }: StepProps) {
  const f = useContext(Frame)
  const pk = usePeek()
  const dense = f?.dense ?? true
  // A short window cannot hold 24 rows: there the list is two columns of feature names.
  const short = useMedia('(max-height: 840px) and (min-width: 1101px)')
  const firstOf = c.ancestry
  const secondOf = c.ancestry2 ?? c.ancestry
  const norm = (first: string | null, second: string | null) => ({
    ancestry: first,
    ancestry2: second === first ? null : second,
  })
  const takeFirst = (slug: string) =>
    set((x) => ({ ...x, ...norm(slug, x.ancestry2 ?? x.ancestry) }))
  const takeSecond = (slug: string) => set((x) => ({ ...x, ...norm(x.ancestry ?? slug, slug) }))
  const takeBoth = (slug: string) => set((x) => ({ ...x, ...norm(slug, slug) }))
  const rows: Row[] = ANCESTRIES.map((a) => {
    const [f1, f2] = a.features
    const has1 = firstOf === a.slug
    const has2 = secondOf === a.slug
    return {
      id: a.slug,
      label: a.name,
      state: has1 && has2 ? 'on' : has1 || has2 ? 'part' : undefined,
      onPick: () => takeBoth(a.slug),
      cells: [
        a.name,
        <CellPick
          on={has1}
          label={`${a.name}, first feature only`}
          onPick={() => takeFirst(a.slug)}
        >
          <Rule f={f1} />
        </CellPick>,
        <CellPick
          on={has2}
          label={`${a.name}, second feature only`}
          onPick={() => takeSecond(a.slug)}
        >
          <Rule f={f2} />
        </CellPick>,
      ],
    }
  })
  const shown = find.ancestry(pk.peek)
  const mixed = d.ancestries.length > 1
  const whole = !!shown && shown.slug === firstOf && shown.slug === secondOf
  const matrix = (list: Row[], names?: boolean) => (
    <Matrix
      label="Ancestries"
      className={names ? 'mx-ancestry names' : 'mx-ancestry'}
      name="Ancestry"
      tpl="minmax(6rem, 0.5fr) minmax(0, 1fr) minmax(0, 1fr)"
      cols={[
        { head: names ? 'First' : 'First feature', kind: 'cell' },
        { head: names ? 'Second' : 'Second feature', kind: 'cell' },
      ]}
      rows={list}
      peek={pk}
      dense={dense}
    />
  )
  const half = Math.ceil(rows.length / 2)
  return (
    <PageFrame
      title="Ancestry"
      rule="Open an ancestry to read and select it. For a Mixed Ancestry, pick the first feature of one and the second feature of another."
      tools={<Density />}
      peek={pk}
      insp={{
        kind: 'Ancestry',
        title: shown?.name,
        status: shown ? (whole ? 'chosen' : 'preview') : d.ancestryName ? 'chosen' : undefined,
        choose: shown && !whole ? { label: 'Select', run: () => takeBoth(shown.slug) } : undefined,
        body: shown ? (
          <>
            <section className="wz-about">
              <h2 className="wz-sub">About the {shown.name}</h2>
              <p>{shown.description}</p>
            </section>
            <PlayCard
              color="var(--kind-heritage)"
              glyph="ancestry"
              name={shown.name}
              href={`/ancestries/${shown.slug}/`}
              type="Ancestry"
              page={shown.source.page}
              foot={
                <>
                  <Button native>
                    <button
                      type="button"
                      className={firstOf === shown.slug ? 'mini on' : 'mini'}
                      aria-pressed={firstOf === shown.slug}
                      onClick={() => takeFirst(shown.slug)}
                    >
                      First only
                    </button>
                  </Button>
                  <Button native>
                    <button
                      type="button"
                      className={secondOf === shown.slug ? 'mini on' : 'mini'}
                      aria-pressed={secondOf === shown.slug}
                      onClick={() => takeSecond(shown.slug)}
                    >
                      Second only
                    </button>
                  </Button>
                  <Chooser />
                </>
              }
            >
              <Features list={shown.features} from={['First', 'Second']} />
            </PlayCard>
          </>
        ) : d.ancestryFeatures.length ? (
          <PlayCard
            color="var(--kind-heritage)"
            glyph="ancestry"
            name={d.ancestryName}
            type={mixed ? 'Mixed Ancestry' : 'Ancestry'}
            page={d.ancestries[0]?.page}
          >
            <Features
              list={d.ancestryFeatures}
              from={mixed ? d.ancestries.map((x) => x.name) : undefined}
            />
            {d.ancestries.map((a) => (
              <details key={a.slug} className="wz-more" open={!mixed}>
                <summary>About the {a.name}</summary>
                <p>{find.ancestry(a.slug)?.description}</p>
              </details>
            ))}
          </PlayCard>
        ) : null,
      }}
    >
      {short && dense ? (
        <div className="mx-pair">
          {matrix(rows.slice(0, half), true)}
          {matrix(rows.slice(half), true)}
        </div>
      ) : (
        matrix(rows)
      )}
    </PageFrame>
  )
}

function CommunityStep({ c, set }: StepProps) {
  const f = useContext(Frame)
  const pk = usePeek()
  const rows: Row[] = COMMUNITIES.map((k) => ({
    id: k.slug,
    label: k.name,
    state: c.community === k.slug ? 'on' : undefined,
    onPick: () => set((x) => ({ ...x, community: k.slug })),
    cells: [
      k.name,
      <Rule f={k.features[0]} />,
      <span className="mx-text mx-aside">{k.adjectives.join(', ')}</span>,
    ],
  }))
  const shown = find.community(pk.peek)
  const chosen = !!shown && shown.slug === c.community
  return (
    <PageFrame
      title="Community"
      rule="The culture or place your character comes from. It gives one feature."
      tools={<Density />}
      peek={pk}
      insp={{
        kind: 'Community',
        title: shown?.name,
        status: shown ? (chosen ? 'chosen' : 'preview') : undefined,
        choose:
          shown && !chosen
            ? {
                label: 'Select',
                run: () => set((x) => ({ ...x, community: shown.slug })),
              }
            : undefined,
        body: shown ? (
          <>
            <section className="wz-about">
              <h2 className="wz-sub">About the {shown.name}</h2>
              <p>{shown.description}</p>
            </section>
            <PlayCard
              color="var(--kind-heritage)"
              glyph="community"
              name={shown.name}
              href={`/communities/${shown.slug}/`}
              type="Community"
              page={shown.source.page}
              foot={<Chooser />}
            >
              <Features list={shown.features} />
              <p className="item-line">
                <b>Often:</b> {shown.adjectives.join(', ')}.
              </p>
            </PlayCard>
          </>
        ) : null,
      }}
    >
      <Matrix
        label="Communities"
        name="Community"
        tpl="minmax(7.5rem, 0.4fr) minmax(0, 1.9fr) minmax(0, 0.6fr)"
        cols={[
          { head: 'Feature', kind: 'text' },
          { head: 'Often', kind: 'text' },
        ]}
        rows={rows}
        peek={pk}
        dense={f?.dense}
        lines={2}
      />
    </PageFrame>
  )
}

/**
 * Transformations (SRD 2.0 p.42): optional, given by the GM during play or
 * offered at creation. One at most, so taking another replaces it.
 */
function TransformationStep({ c, set }: StepProps) {
  const f = useContext(Frame)
  const pk = usePeek()
  const take = (slug: string | null) => set((x) => setTransformation(x, slug))
  const held = find.transformation(c.transformation)
  const first = find.ancestry(c.ancestry)
  const heritage = [first?.features[0], (find.ancestry(c.ancestry2) ?? first)?.features[1]]
  const answer = (i: number, text: string) =>
    set((x) => {
      const list = [...x.transformationAnswers]
      list[i] = text
      return { ...x, transformationAnswers: Array.from(list, (a) => a ?? '') }
    })
  const rows: Row[] = [
    {
      id: NONE,
      label: 'None',
      state: c.transformation === null ? 'on' : undefined,
      direct: true,
      onPick: () => take(null),
      cells: ['None', <span className="mx-text">No transformation.</span>, ''],
    },
    ...TRANSFORMATIONS.map(
      (t): Row => ({
        id: t.slug,
        label: t.name,
        state: c.transformation === t.slug ? 'on' : undefined,
        onPick: () => take(t.slug),
        cells: [t.name, <Rule f={t.features[0]} />, <Rule f={t.features[1]} />],
      }),
    ),
  ]
  const shown = find.transformation(pk.peek)
  const chosen = !!shown && shown.slug === c.transformation
  return (
    <PageFrame
      title="Transformation"
      rule="Optional, and only with your GM: a benefit with a drawback, held beside your heritage and outside your loadout. A character can have one."
      tools={<Density />}
      peek={pk}
      aside={
        held ? (
          <>
            {held.slug === 'shapeshifter' && (
              <>
                <h2 className="wz-sub">Only Skin Deep: the ancestry feature you keep</h2>
                {heritage.every((x) => x) ? (
                  <div className="skin-deep">
                    {heritage.map((x, i) =>
                      x ? (
                        <Button native size="sm" key={x.name}>
                          <button
                            type="button"
                            className="mini"
                            aria-pressed={(c.skinDeep ?? 0) === i}
                            onClick={() => set((y) => ({ ...y, skinDeep: i }))}
                          >
                            {x.name}
                          </button>
                        </Button>
                      ) : null,
                    )}
                  </div>
                ) : (
                  <p className="empty-note">
                    Choose an <a href={href.build(c.id, 'ancestry')}>ancestry</a> first.
                  </p>
                )}
              </>
            )}
            {held.slug === 'reanimated' && (
              <p className="wz-prose">
                Your loadout starts at one card. Each downtime move spent on it raises it by one, up
                to five: raise it from the sheet.
              </p>
            )}
            <h2 className="wz-sub">{held.name}: questions</h2>
            {held.questions.map((q, i) => (
              <label key={q} className="question">
                <span>{q}</span>
                <textarea
                  rows={2}
                  value={c.transformationAnswers[i] ?? ''}
                  onChange={(e) => answer(i, e.target.value)}
                />
              </label>
            ))}
          </>
        ) : undefined
      }
      insp={{
        kind: 'Transformation',
        title: shown?.name,
        status: shown ? (chosen ? 'chosen' : 'preview') : undefined,
        choose: shown && !chosen ? { label: 'Select', run: () => take(shown.slug) } : undefined,
        body: shown ? (
          <>
            <section className="wz-about">
              <h2 className="wz-sub">About the {shown.name}</h2>
              <Md text={shown.description} />
            </section>
            <PlayCard
              color="var(--kind-heritage)"
              glyph="transformation"
              name={shown.name}
              href={`/transformations/${shown.slug}/`}
              type="Transformation"
              page={shown.source.page}
              foot={<Chooser />}
            >
              <Features list={shown.features} />
              <h4 className="wz-sub">Questions</h4>
              <ul className="wz-prose">
                {shown.questions.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            </PlayCard>
          </>
        ) : null,
      }}
    >
      <Matrix
        label="Transformations"
        name="Transformation"
        tpl="minmax(7.5rem, 0.4fr) minmax(0, 1.25fr) minmax(0, 1.25fr)"
        cols={[
          { head: 'Feature', kind: 'text' },
          { head: 'Feature', kind: 'text' },
        ]}
        rows={rows}
        peek={pk}
        dense={f?.dense}
        lines={2}
      />
    </PageFrame>
  )
}

/* ---- 3 Traits ---- */

const TRAIT_VALUES = [2, 1, 0, -1]

/** Give the build its suggested spread, with a way back. */
function useSuggested(c: Character) {
  const f = useContext(Frame)
  const sug = suggestTraits(c)
  return {
    sug,
    matches: TRAITS.every((t) => c.traits[t] === sug.traits[t]),
    apply: () =>
      f?.act(
        (x) => ({ ...x, traits: { ...sug.traits } }),
        (before) =>
          TRAITS.some((t) => before.traits[t] !== null)
            ? 'Traits set to the suggested spread.'
            : null,
      ),
  }
}

function TraitsStep({ c, d, set, traitNotes }: StepProps & { traitNotes: Record<string, string> }) {
  const f = useContext(Frame)
  const left = traitsLeft(c)
  const { sug, matches, apply } = useSuggested(c)
  const blank = TRAITS.every((t) => c.traits[t] === null)
  // A pool token is spent once its value is assigned; repeats are spent last to first.
  const remaining = [...left]
  const pool = TRAIT_POOL.map((v) => {
    const i = remaining.indexOf(v)
    if (i >= 0) remaining.splice(i, 1)
    return { v, open: i >= 0 }
  })
  const note = (t: Trait) => (traitNotes[t] ?? '').replace(/^\(.*?\)\s*/, '')
  const rows: Row[] = TRAITS.map((t) => {
    const v = c.traits[t]
    return {
      id: t,
      label: cap(t),
      lead: (
        <span className={`wz-trait-val${v === null ? ' none' : ''}`}>
          {v === null ? '·' : signed(v)}
        </span>
      ),
      cells: [
        <>
          {cap(t)}
          <small>{TRAIT_VERBS[t]}</small>
        </>,
        <>
          <span className="mx-text">{note(t)}</span>
          <span className="mx-tags">
            {sug.reasons[t].map((x) => (
              <span key={x} className="type">
                {x}
              </span>
            ))}
          </span>
        </>,
        ...TRAIT_VALUES.map((value) => (
          <CellPick
            key={value}
            className={`tval${left.includes(value) || v === value ? '' : ' held'}`}
            on={v === value}
            label={cap(t)}
            onPick={() => set((x) => (x.traits[t] === value ? x : setTrait(x, t, value)))}
          >
            {signed(value)}
          </CellPick>
        )),
      ],
    }
  })
  return (
    <PageFrame
      title="Traits"
      rule="Give each trait one value. Picking a value another trait holds swaps the two."
      tools={
        <>
          <Button native>
            <button
              type="button"
              className="btn wz-suggest"
              aria-pressed={matches}
              onClick={() => matches || apply()}
            >
              {matches ? 'Suggested ✓' : 'Use suggested'}
            </button>
          </Button>
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              aria-disabled={blank}
              onClick={() =>
                blank ||
                f?.act(
                  (x) => ({
                    ...x,
                    traits: Object.fromEntries(TRAITS.map((t) => [t, null])) as Character['traits'],
                  }),
                  () => 'Traits cleared.',
                )
              }
            >
              Clear
            </button>
          </Button>
          <Density />
        </>
      }
      aside={
        <>
          <h2 className="wz-sub">Suggested spread</h2>
          <p className="wz-prose">
            Duality.town’s own suggestion, worked out from this build. It is not an official spread.{' '}
            {sug.fromBuild
              ? 'The highest values go to the trait your primary weapon attacks with and to your Spellcast trait, then to traits your features name.'
              : 'Nothing chosen yet points at a trait, so this is a general spread.'}
          </p>
          <ul className="wz-suggested">
            {[...TRAITS]
              .sort((a, b) => sug.traits[b] - sug.traits[a])
              .map((t) => (
                <li key={t} className={c.traits[t] === sug.traits[t] ? 'same' : undefined}>
                  <b>{signed(sug.traits[t])}</b>
                  <span>{cap(t)}</span>
                  <small>{sug.reasons[t].join(', ') || 'nothing in this build uses it yet'}</small>
                </li>
              ))}
          </ul>
          {!d.primary && (
            <p className="wz-prose">
              No primary weapon yet. A weapon attacks with the trait it names, so the suggestion
              will follow the one you choose: the Primary page offers it again.
            </p>
          )}
        </>
      }
    >
      <Matrix
        label="Traits"
        className="mx-traits"
        name="Trait"
        tpl="minmax(13.5rem, 0.5fr) minmax(0, 1.5fr) 3rem 3rem 3rem 3rem"
        cols={[
          { head: 'You roll it to', kind: 'text' },
          { head: '+2', kind: 'cell' },
          { head: '+1 ×2', kind: 'cell' },
          { head: '+0 ×2', kind: 'cell' },
          { head: '−1', kind: 'cell' },
        ]}
        rows={rows}
        dense={f?.dense}
        lines={2}
        note={
          <span className="wz-filters">
            <span className="wz-filters-label">Left to assign</span>
            <span
              className="pool"
              role="img"
              aria-label={`Left to assign: ${left.map(signed).join(', ') || 'none'}`}
            >
              {pool.map((token, i) => (
                <span key={i} className={token.open ? 'token' : 'token spent'}>
                  {signed(token.v)}
                </span>
              ))}
            </span>
            {left.length === 0 && <span>All assigned</span>}
          </span>
        }
      />
    </PageFrame>
  )
}

/* ---- 4 Gear: primary, secondary, armor and pack ---- */

const TRAIT_ABBR = (t: string) => (t === 'spellcast' ? 'Spell' : cap(t).slice(0, 3))
const TYPE_ABBR: Record<string, string> = {
  physical: 'phy',
  magic: 'mag',
  'physical or magic': 'phy/mag',
}

function Facets<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: readonly (readonly [T, string])[]
  value: T | null
  onChange: (v: T | null) => void
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot sit inline in the toolbar
    <span className="facets" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <Button native key={v}>
          <button
            type="button"
            className="facet"
            aria-pressed={value === v}
            onClick={() => onChange(value === v ? null : v)}
          >
            {text}
          </button>
        </Button>
      ))}
    </span>
  )
}

const TRAIT_FACETS = [
  ['agility', 'Agi'],
  ['strength', 'Str'],
  ['finesse', 'Fin'],
  ['instinct', 'Ins'],
  ['presence', 'Pre'],
  ['knowledge', 'Kno'],
] as const
const TYPE_FACETS = [
  ['physical', 'Phy'],
  ['magic', 'Mag'],
] as const
const HAND_FACETS = [
  ['One-Handed', '1H'],
  ['Two-Handed', '2H'],
] as const
/** `secondary` when the off hand is left empty on purpose. */
const NONE = 'none'

function WeaponStep({ c, d, set, slot }: StepProps & { slot: 'primary' | 'secondary' }) {
  const f = useContext(Frame)
  const pk = usePeek()
  const [trait, setTraitFilter] = useState<Trait | null>(null)
  const [type, setType] = useState<'physical' | 'magic' | null>(null)
  const [hands, setHands] = useState<'One-Handed' | 'Two-Handed' | null>(null)
  const primary = slot === 'primary'
  const held = primary ? c.primary : c.secondary
  const closed = !primary && noOffhand(c)
  const brawler = primary && d.cls?.slug === 'brawler'
  const pick = (slug: string | null) =>
    primary
      ? f?.act(
          (x) => (x.primary === slug ? x : setPrimary(x, slug)),
          (before, after) =>
            before.secondary && !after.secondary
              ? `${find.weapon(before.secondary)?.name} put away: your primary now takes both hands.`
              : null,
        )
      : set((x) => (x.secondary === slug ? x : { ...x, secondary: slug }))
  const modOf = (w: Weapon) => {
    const t =
      TRAITS.find((x) => x === w.trait) ?? (w.trait === 'spellcast' ? d.spellcastTrait : null)
    return t ? d.traits[t] : null
  }
  const weapons = WEAPONS.filter(
    (w) =>
      w.tier <= d.tier &&
      w.slot === slot &&
      (w.slug === held ||
        ((!trait || w.trait === trait) &&
          (!type || w.damage.type.includes(type)) &&
          (!hands || w.burden === hands))),
  )
  const rows: Row[] = weapons.map((w) => {
    const mod = modOf(w)
    return {
      id: w.slug,
      label: w.name,
      state: held === w.slug ? 'on' : undefined,
      disabled: closed,
      onPick: () => pick(w.slug),
      cells: [
        <>
          {w.name}
          {w.burden === 'Two-Handed' && (
            <>
              {' '}
              <span className="hands" title="Two-handed">
                2H<span className="sr"> two-handed</span>
              </span>
            </>
          )}
        </>,
        <>
          {TRAIT_ABBR(w.trait)}
          {mod && (
            <b className={`wz-mod${mod.value > 0 ? ' up' : mod.value < 0 ? ' down' : ''}`}>
              {signed(mod.value)}
            </b>
          )}
        </>,
        w.range,
        <>
          {w.damage.dice} <span className="muted">{TYPE_ABBR[w.damage.type]}</span>
        </>,
        <Rule f={w.feature} />,
      ],
    }
  })
  if (brawler)
    rows.unshift({
      id: UNARMED,
      label: 'Brawler’s Strike',
      state: c.primary === UNARMED ? 'on' : undefined,
      onPick: () => pick(UNARMED),
      cells: [
        'Brawler’s Strike',
        'Any',
        'Melee',
        <>
          d8+d6 <span className="muted">phy</span>
        </>,
        <Rule f={{ name: 'I Am the Weapon', text: 'No Active Weapons; +1 to Evasion.' }} />,
      ],
    })
  if (!primary)
    rows.unshift({
      id: NONE,
      label: 'Nothing',
      state: !closed && c.secondary === null ? 'on' : undefined,
      disabled: closed,
      direct: true,
      onPick: () => pick(null),
      cells: ['Nothing', '', '', '', <span className="mx-text">Leave your off hand free.</span>],
    })
  const shownW = find.weapon(pk.peek)
  const shownUnarmed = pk.peek === UNARMED
  const sw =
    shownUnarmed && primary
      ? derive({ ...c, primary: UNARMED }).primary
      : sheetWeapon(shownW, d.proficiency)
  const chosen = !!sw && (shownUnarmed ? held === UNARMED : shownW?.slug === held)
  const unset = TRAITS.every((t) => c.traits[t] === null)
  const { sug, apply } = useSuggested(c)
  // The trait the weapon being read attacks with, when the suggested spread would raise it.
  // It shows before Select as after, so selecting never pushes the card's foot down.
  const readW = shownW ?? find.weapon(held)
  const heldTrait = TRAITS.find(
    (t) => t === (readW?.trait === 'spellcast' ? d.spellcastTrait : readW?.trait),
  )
  const behind =
    primary && heldTrait && (c.traits[heldTrait] ?? 0) < sug.traits[heldTrait] ? heldTrait : null
  return (
    <PageFrame
      title={primary ? 'Primary weapon' : 'Secondary weapon'}
      rule={
        primary
          ? 'One two-handed weapon, or a one-handed one with a secondary on the next page. The number beside a trait is your own modifier with it.'
          : 'Optional: a one-handed weapon or shield for your off hand.'
      }
      tools={<Density />}
      peek={pk}
      insp={{
        kind: primary ? 'Primary weapon' : 'Secondary weapon',
        title: sw?.name,
        status: sw ? (chosen ? 'chosen' : 'preview') : undefined,
        choose:
          sw && !chosen && !closed
            ? {
                label: 'Select',
                run: () => pick(shownUnarmed ? UNARMED : (sw.slug ?? '')),
              }
            : undefined,
        body: sw ? (
          <WeaponSlot
            slot={primary ? 'Primary' : 'Secondary'}
            w={sw}
            d={d}
            foot={<Chooser />}
            note={
              unset ? (
                <p className="wz-prose">
                  Your traits are not assigned yet, so no attack modifier shows. A weapon attacks
                  with the trait it names.
                </p>
              ) : behind ? (
                <div className="wz-hint">
                  <p className="wz-prose">
                    This weapon attacks with {cap(behind)}, where you have{' '}
                    {signed(c.traits[behind] ?? 0)}. The suggested spread would make it{' '}
                    {signed(sug.traits[behind])}.
                  </p>
                  <Button native size="sm">
                    <button type="button" className="mini" onClick={apply}>
                      Use suggested traits
                    </button>
                  </Button>
                </div>
              ) : undefined
            }
          />
        ) : null,
      }}
    >
      <Matrix
        label={primary ? 'Primary weapons' : 'Secondary weapons'}
        name={
          <>
            Weapon <small>{weapons.length}</small>
          </>
        }
        tpl="minmax(9.5rem, 0.9fr) 4.6rem 4.6rem 5.6rem minmax(0, 1.5fr)"
        cols={[
          { head: 'Trait', kind: 'tag', label: 'Trait' },
          { head: 'Range', kind: 'tag', label: 'Range' },
          { head: 'Damage', kind: 'tag', label: 'Damage' },
          { head: 'Feature', kind: 'text' },
        ]}
        rows={rows}
        peek={pk}
        dense={f?.dense}
        note={
          closed ? (
            `${d.primary?.name ?? 'Your primary'} takes both hands. Choose a one-handed primary to open these.`
          ) : (
            <span className="wz-filters">
              <span className="wz-filters-label">Show only</span>
              <Facets
                label="Trait"
                options={TRAIT_FACETS}
                value={trait}
                onChange={setTraitFilter}
              />
              <Facets label="Damage type" options={TYPE_FACETS} value={type} onChange={setType} />
              {primary && (
                <Facets label="Hands" options={HAND_FACETS} value={hands} onChange={setHands} />
              )}
            </span>
          )
        }
      />
    </PageFrame>
  )
}

function ArmorStep({ c, d, set }: StepProps) {
  const f = useContext(Frame)
  const pk = usePeek()
  const items = classItems(d.cls)
  const armors = ARMOR.filter((a) => a.tier <= d.tier)
  // The numbers each set would give this character, features and bonuses included.
  const worn = (slug: string) => derive({ ...c, armor: slug })
  const rows: Row[] = [...armors.map((a) => a.slug), UNARMORED].map((slug) => {
    const a = find.armor(slug)
    const w = worn(slug)
    return {
      id: slug,
      label: a?.name ?? 'Unarmored',
      state: c.armor === slug ? ('on' as const) : undefined,
      onPick: () => set((x) => ({ ...x, armor: slug })),
      cells: [
        a?.name ?? 'Unarmored',
        `${w.major.value} / ${w.severe.value}`,
        w.armorScore.value,
        a ? (
          <Rule f={a.feature} />
        ) : (
          <span className="mx-text">Major is your level, Severe is twice your level.</span>
        ),
      ],
    }
  })
  const potionRows: Row[] = (Object.keys(POTIONS) as Potion[]).map((p) => ({
    id: `potion-${p}`,
    label: POTIONS[p],
    state: c.potion === p ? 'on' : undefined,
    onPick: () => set((x) => ({ ...x, potion: p })),
    cells: [POTIONS[p], <span className="mx-text">{POTION_RULE[p]}</span>],
  }))
  const itemRows: Row[] = items.map((item, i) => ({
    id: `item-${i}`,
    label: item,
    state: c.classItem === i ? 'on' : undefined,
    onPick: () => set((x) => ({ ...x, classItem: i })),
    cells: [item],
  }))
  // Only armor has more to say than its row: other rows leave the pane on the armor.
  const peeked = pk.peek === UNARMORED || find.armor(pk.peek) ? pk.peek : null
  const slug = peeked
  const shown: Armor | undefined = find.armor(slug)
  const chosen = !!slug && slug === c.armor
  const w = slug ? worn(slug) : null
  return (
    <PageFrame
      title="Armor and pack"
      rule="One set of armor, one potion and one class item. Everyone also carries a torch, 50 feet of rope, basic supplies and a handful of gold."
      tools={<Density />}
      peek={pk}
      insp={{
        kind: 'Armor',
        title: shown?.name ?? 'Unarmored',
        status: w ? (chosen ? 'chosen' : 'preview') : undefined,
        choose:
          w && slug && !chosen
            ? {
                label: 'Select',
                run: () => set((x) => ({ ...x, armor: slug })),
              }
            : undefined,
        body: w ? (
          <PlayCard
            className="item"
            color="var(--kind-armor)"
            glyph="armor"
            banner={shown ? { label: 'Tier', value: shown.tier } : undefined}
            name={shown?.name ?? 'Unarmored'}
            href={shown ? `/armor/${shown.slug}/` : undefined}
            type={
              shown
                ? `Armor · Base ${shown.thresholds.major} / ${shown.thresholds.severe}`
                : 'No armor'
            }
            badge={
              shown ? (
                <>
                  {shown.baseScore}
                  <Mark kind="armor" on />
                </>
              ) : undefined
            }
            badgeTitle="Base Armor Score"
            page={shown?.source.page}
            note={
              <p className="wz-prose">
                The numbers at the top are yours with this armor on. Damage at or above <b>Major</b>{' '}
                marks 2 Hit Points; at or above <b>Severe</b>, 3; below Major, 1. Your{' '}
                <b>Armor Score</b> is how many Armor Slots you have: mark one to take 1 fewer.
              </p>
            }
            foot={<Chooser />}
          >
            <dl className="wz-sets">
              {(
                [
                  ['Major', w.major],
                  ['Severe', w.severe],
                  ['Armor Score', w.armorScore],
                  ['Evasion', w.evasion],
                ] as [string, Stat | null][]
              ).map(([k, stat]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>
                    <Calc lines={working(stat)} total={stat?.value}>
                      {stat?.value ?? '–'}
                    </Calc>
                  </dd>
                </div>
              ))}
            </dl>
            {shown ? (
              <>
                <p className="item-line">
                  Base thresholds{' '}
                  <b>
                    {shown.thresholds.major} / {shown.thresholds.severe}
                  </b>
                  , plus your level ({d.level}). Base Armor Score <b>{shown.baseScore}</b>.
                </p>
                {shown.feature && (
                  <div className="feat">
                    <b>{shown.feature.name}.</b> {shown.feature.text}
                  </div>
                )}
              </>
            ) : (
              <p className="item-line">
                Unarmored, your Major threshold is your level and your Severe threshold is twice
                your level.
              </p>
            )}
          </PlayCard>
        ) : null,
      }}
    >
      <Matrix
        label="Armor"
        name="Armor"
        tpl="minmax(9.5rem, 0.9fr) 6.6rem 3.4rem minmax(0, 1.8fr)"
        cols={[
          { head: 'Thresholds', kind: 'tag', label: 'Thresholds', show: true },
          { head: 'Score', kind: 'num', label: 'Armor Score', show: true },
          { head: 'Feature', kind: 'text' },
        ]}
        rows={rows}
        peek={pk}
        dense={f?.dense}
        lines={2}
      />
      <Matrix
        label="Potion"
        className="capped"
        plain
        name="Potion: choose one"
        tpl="minmax(9.5rem, 0.9fr) minmax(0, 2fr)"
        cols={[{ head: 'When you drink it', kind: 'text' }]}
        rows={potionRows}
        peek={pk}
      />
      <Matrix
        label="Class item"
        className="capped"
        plain
        name="Class item: choose one. A keepsake with no rule of its own"
        tpl="minmax(0, 1fr)"
        cols={[]}
        rows={itemRows}
        peek={pk}
        note={items.length === 0 ? 'Choose a class first: each class offers two items.' : undefined}
      />
    </PageFrame>
  )
}

/* ---- 5 Experiences ---- */

/** Left and right arrows move through a run of buttons that is one tab stop. */
function arrowKeys(e: React.KeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button')]
  const to = all[all.indexOf(e.target as HTMLElement) + (e.key === 'ArrowRight' ? 1 : -1)]
  if (!to) return
  e.preventDefault()
  to.focus()
}

function ExperiencesStep({ c, d, set, examples }: StepProps & { examples: ExampleGroup[] }) {
  const [active, setActive] = useState(0)
  const clank = d.ancestryFeatures.some((f) => f.name === 'Purposeful Design')
  const write = (i: number, text: string) =>
    set((x) => {
      const experiences: [string, string] = [...x.experiences]
      experiences[i] = text
      return { ...x, experiences }
    })
  const fill = (text: string) => {
    const target = c.experiences[active]?.trim()
      ? c.experiences.findIndex((e) => !e.trim())
      : active
    const i = target < 0 ? active : target
    write(i, text)
    setActive(i === 0 && !c.experiences[1]?.trim() ? 1 : i)
  }
  return (
    <PageFrame
      title="Experiences"
      rule="Two words or phrases for what your character has lived through, each at +2. Type your own or choose an example."
      aside={
        <>
          <p className="wz-prose">
            When an Experience fits what you are doing, <b>spend a Hope</b> to add its modifier to
            the roll.
          </p>
          <p className="wz-prose">
            Keep each one narrow. “Lucky” fits every roll, so it is too broad; one that grants a
            spell or a power is not an Experience.
          </p>
          {clank && (
            <p className="wz-prose">
              <b>Purposeful Design.</b> As a Clank, mark the Experience that fits your purpose: it
              is +3 for good.
            </p>
          )}
        </>
      }
    >
      <div className="exp-inputs">
        {[0, 1].map((i) => (
          <label key={i} className={`exp-input${active === i ? ' active' : ''}`}>
            <span className="exp-mod">
              {signed(2 + (clank && c.boostedExperience === i ? 1 : 0))}
            </span>
            <input
              value={c.experiences[i] ?? ''}
              placeholder={i === 0 ? 'First Experience' : 'Second Experience'}
              aria-label={i === 0 ? 'First Experience' : 'Second Experience'}
              maxLength={60}
              onFocus={() => setActive(i)}
              onChange={(e) => write(i, e.target.value)}
            />
            {clank && (
              <Button native>
                <button
                  type="button"
                  className="facet"
                  aria-pressed={c.boostedExperience === i}
                  title="Clank, Purposeful Design: one Experience gains a permanent +1"
                  onClick={() => set((x) => ({ ...x, boostedExperience: i }))}
                >
                  +1 Purposeful Design
                </button>
              </Button>
            )}
          </label>
        ))}
      </div>
      <h2 className="col-head">
        Examples from the SRD{' '}
        <small>Choosing one fills the {active === 0 ? 'first' : 'second'} Experience</small>
      </h2>
      <dl className="examples">
        {examples.map((g) => (
          <div key={g.group}>
            <dt>{g.group}</dt>
            {/* biome-ignore lint/a11y/noStaticElementInteractions: the arrows move between this group's buttons */}
            <dd onKeyDown={arrowKeys}>
              {g.items.map((item, n) => (
                <Button native key={item}>
                  <button
                    type="button"
                    className="example"
                    tabIndex={n === 0 ? 0 : -1}
                    aria-pressed={c.experiences.includes(item)}
                    onClick={() => fill(item)}
                  >
                    {item}
                  </button>
                </Button>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </PageFrame>
  )
}

/* ---- 6 Domain cards ---- */

function CardsStep({ c, d, set }: StepProps) {
  const f = useContext(Frame)
  const pk = usePeek()
  const fromLevels = c.levels.flatMap((l) => [l.card, ...l.advancements.map((a) => a.card)])
  const cards = d.cls
    ? d.cls.domains.flatMap((domain) =>
        DOMAIN_CARDS.filter((k) => k.domain === domain && k.level === 1),
      )
    : []
  const rows: Row[] = cards.map((k) => {
    const later = fromLevels.includes(k.slug)
    return {
      id: k.slug,
      label: k.name,
      state: later || c.cards.includes(k.slug) ? 'on' : undefined,
      disabled: later,
      onPick: () => set((x) => toggleCard(x, k.slug)),
      cells: [
        <>
          {k.name}
          {later && <small>Taken when levelling up</small>}
        </>,
        <span className="mx-domains">
          <DomainIcon domain={k.domain} />
          <span>
            {cap(k.domain)} {cap(k.type)}
          </span>
        </span>,
        k.recallCost,
        <span className="mx-text">
          <Md inline text={flat(k.text)} />
        </span>,
      ],
    }
  })
  const shown = find.card(pk.peek)
  const chosen = !!shown && c.cards.includes(shown.slug)
  return (
    <PageFrame
      title="Domain cards"
      rule={
        startCards(c) > START_CARDS
          ? 'Three level 1 cards from your class’s domains, in any mix: two, and one more from Prepared. Open a card to read and select it; a fourth replaces your earliest.'
          : 'Two level 1 cards from your class’s domains, in any mix. Open a card to read and select it; a third replaces your earliest.'
      }
      tools={
        <>
          <span className="wz-count">
            {Array.from({ length: startCards(c) }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed row of marks
              <Mark key={i} kind="hope" on={c.cards.length > i} />
            ))}
            {c.cards.length} of {startCards(c)}
          </span>
          <Density />
        </>
      }
      peek={pk}
      insp={{
        kind: 'Domain card',
        title: shown?.name,
        status: shown ? (chosen ? 'chosen' : 'preview') : undefined,
        choose:
          shown && !fromLevels.includes(shown.slug)
            ? {
                label: chosen ? 'Put back' : 'Select',
                run: () => set((x) => toggleCard(x, shown.slug)),
              }
            : undefined,
        body: shown ? (
          <HandCard
            card={shown}
            on={chosen}
            note={
              <p className="wz-prose">
                The number with the bolt is the <b>Recall Cost</b>: the Stress you mark to bring the
                card back from your vault outside a rest. Both of your first cards start in your
                loadout.
              </p>
            }
          >
            <Chooser />
          </HandCard>
        ) : null,
      }}
    >
      {d.cls ? (
        <Matrix
          label="Level 1 domain cards"
          name="Card"
          tpl="minmax(9.5rem, 0.6fr) 8.6rem 3.2rem minmax(0, 3fr)"
          dense={f?.dense}
          lines={2}
          cols={[
            { head: 'Domain and type', kind: 'tag' },
            { head: 'Recall', kind: 'num', label: 'Recall Cost', show: true },
            { head: 'Rule', kind: 'text' },
          ]}
          rows={rows}
          peek={pk}
        />
      ) : (
        <p className="empty-note">
          Choose a <a href={href.build(c.id, 'class')}>class</a> first: it decides which domains you
          draw from.
        </p>
      )}
    </PageFrame>
  )
}

/* ---- 7 Story ---- */

function StoryStep({ c, d, set }: StepProps) {
  const cls = d.cls
  const answer = (key: 'background' | 'connections', i: number, text: string) =>
    set((x) => {
      const list = [...x[key]]
      list[i] = text
      return { ...x, [key]: Array.from(list, (a) => a ?? '') }
    })
  const column = (key: 'background' | 'connections', title: string, questions: string[]) => (
    <div>
      <h2 className="col-head">{title}</h2>
      {questions.map((q, i) => (
        <label key={q} className="question">
          <span>{q}</span>
          <textarea
            rows={2}
            value={c[key][i] ?? ''}
            onChange={(e) => answer(key, i, e.target.value)}
          />
        </label>
      ))}
    </div>
  )
  const open = PAGES.filter((p) => !OPTIONAL.includes(p) && !pageDone(p, c))
  return (
    <PageFrame
      title="Story"
      rule="Background questions and connections change no numbers. Answer them now, at the table, or not at all."
      aside={
        <>
          <Sets
            text
            items={[
              ['Class', summary('class', c, d) || '—'],
              [
                'Heritage',
                [d.ancestryName, d.community?.name, d.transformation?.name]
                  .filter(Boolean)
                  .join(' · ') || '—',
              ],
              ['Traits', summary('traits', c, d) || '—'],
              [
                'Gear',
                [d.primary?.name, d.secondary?.name, d.armor?.name].filter(Boolean).join(', ') ||
                  '—',
              ],
              ['Experiences', summary('experiences', c, d) || '—'],
              ['Cards', summary('cards', c, d) || '—'],
            ]}
          />
          {open.length > 0 ? (
            <>
              <h2 className="wz-sub">Still to choose</h2>
              <ul className="wz-open">
                {open.map((p) => (
                  <li key={p}>
                    <a href={href.build(c.id, p)}>{PAGE_LABEL[p]}</a>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="wz-prose">
              Everything the SRD asks for is chosen. The sheet is ready to play from.
            </p>
          )}
        </>
      }
    >
      {cls ? (
        <div className="two-col">
          {column('background', 'Background', cls.backgroundQuestions)}
          {column('connections', 'Connections', cls.connections)}
        </div>
      ) : (
        <p className="empty-note">
          Choose a <a href={href.build(c.id, 'class')}>class</a> first: each class asks its own
          questions.
        </p>
      )}
    </PageFrame>
  )
}
