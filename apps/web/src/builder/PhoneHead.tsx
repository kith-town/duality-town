/**
 * How a sheet opens on a phone: whose it is, then the tabs, then their numbers in one row. The tabs
 * and the row stay at the top of the window. Play has every mark in full under its tabs, so there
 * the row comes once those have scrolled away.
 */
import { Button } from 'kithtown/ui/react/button'
import { makeRoom } from 'kithtown/ui/stuck'
import { type MouseEvent, type RefObject, useEffect, useRef, useState } from 'react'
import { Artwork } from './Artwork'
import { callName, classLine } from './callName'
import type { Desk } from './desk'
import { Seal } from './Seal'
import type { AtTable } from './Sheet'
import { href, type SheetPage } from './store'
import { usePassed } from './useTall'
import { Stepper } from './Vitals'

type Counter = 'hp' | 'stress' | 'armor' | 'hope'

/** The height the tabs and the row have together, as the style sheet draws them. */
const HEAD = 100

export function PhoneHead({
  desk,
  table,
  pages,
  page,
  at,
  marks,
  dying
}: {
  desk: Desk
  table: AtTable | null
  pages: readonly (readonly [SheetPage, string])[]
  page: SheetPage
  at: (p: SheetPage) => string
  /** The marks in full, on Play. */
  marks: RefObject<HTMLElement | null>
  /** Opens the death moves, while one is called for. */
  dying: (() => void) | null
}) {
  const { c, d, readOnly } = desk
  const passed = usePassed(marks, -HEAD)
  const over = page === 'sheet'
  const who = useRef<HTMLElement>(null)
  const tabs = useRef<HTMLElement>(null)
  // What the keyboard reaches scrolls clear of the tabs.
  useEffect(() => (tabs.current ? makeRoom(tabs.current, 'top') : undefined), [])
  const back = table?.back ?? (readOnly ? null : { href: href.roster, label: 'All characters' })
  /** A page opened from the stuck tabs opens at its start. */
  const toStart = (e: MouseEvent) => {
    // To a new tab or window: this page stays where it is.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    requestAnimationFrame(() => {
      const start = (who.current?.getBoundingClientRect().bottom ?? 0) + window.scrollY
      if (window.scrollY > start) window.scrollTo({ top: start, behavior: 'instant' })
    })
  }
  return (
    <>
      <header className="ph ph-who" ref={who}>
        {back && (
          <a className="ph-back" href={back.href}>
            <span aria-hidden="true">‹</span>
            <span className="sr-only">Back to {back.label}</span>
          </a>
        )}
        <div className="ph-name">
          <h1>
            {callName(c)} {c.private && !readOnly && <small className="private">Private</small>}
          </h1>
          <p>{classLine(d) || 'No class yet'}</p>
        </div>
        <Seal level={d.level} tier={d.tier} />
        <Artwork c={c} readOnly={readOnly} small={at('story')} />
      </header>
      <nav className="ph ph-tabs sheet-tabs" aria-label="Sheet pages" ref={tabs}>
        {pages.map(([id, label]) => (
          <a
            key={id}
            href={at(id)}
            aria-current={page === id ? 'page' : undefined}
            onClick={toStart}
          >
            {label}
          </a>
        ))}
      </nav>
      <div className={over ? 'ph ph-bar over' : 'ph ph-bar'}>
        {(!over || passed) && <Counters desk={desk} dying={dying} />}
      </div>
    </>
  )
}

/** Evasion and the thresholds to read, and the four marks: pressing one opens its − and +. */
function Counters({
  desk: { c, d, play, readOnly },
  dying
}: {
  desk: Desk
  dying: (() => void) | null
}) {
  const [open, setOpen] = useState<Counter | null>(null)
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => (bar.current ? makeRoom(bar.current, 'top') : undefined), [])
  const counters: readonly (readonly [string, Counter, number])[] = [
    ['HP', 'hp', d.hp?.value ?? 0],
    ['Stress', 'stress', d.stress.value],
    ['Armor', 'armor', d.armorScore.value],
    ['Hope', 'hope', d.hopeMax]
  ]
  const shown = counters.find(([, key]) => key === open)
  const major = `Major ${d.major.value}, Severe ${d.severe.value}`
  return (
    <div ref={bar}>
      {/* biome-ignore lint/a11y/useSemanticElements: numbers to read and press, not a form's group */}
      <div className="ph-nums" role="group" aria-label="Marks">
        <span>
          <b>{d.evasion?.value ?? '–'}</b> Evasion
        </span>
        <span>
          <b aria-hidden="true">
            {d.major.value}/{d.severe.value}
          </b>{' '}
          Damage <span className="sr-only">{major}</span>
        </span>
        {counters.map(([label, key, max]) => {
          const says = (
            <>
              <b>
                {Math.min(c.play[key], max)}/{max}
              </b>{' '}
              {label}
            </>
          )
          return readOnly ? (
            <span key={key} className={`ph-${key}`}>
              {says}
            </span>
          ) : (
            <button
              key={key}
              type="button"
              className={`ph-${key}`}
              aria-expanded={open === key}
              onClick={() => setOpen(open === key ? null : key)}
            >
              {says}
            </button>
          )
        })}
      </div>
      {shown && !readOnly && (
        <div className="ph-step">
          <Stepper
            label={shown[0]}
            value={c.play[shown[1]]}
            max={shown[2]}
            onChange={n => play({ [shown[1]]: n })}
            hope={shown[1] === 'hope'}
          />
        </div>
      )}
      {dying && (
        <div className="ph-dying">
          <b>Last Hit Point marked</b>
          <Button native>
            <button type="button" className="btn" onClick={dying}>
              {c.play.death ? 'Finish death move' : 'Death move'}
            </button>
          </Button>
        </div>
      )}
    </div>
  )
}
