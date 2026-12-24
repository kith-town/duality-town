/**
 * How a sheet opens on a phone (`PhoneTop.tsx`): its marks are the row under the tabs. Play has every
 * mark in full under its tabs, so there the row comes once those have scrolled away.
 */
import { Button } from 'kithtown/ui/react/button'
import { type RefObject, useState } from 'react'
import { Artwork } from './Artwork'
import { callName, classLine } from './callName'
import type { Desk } from './desk'
import { PhoneRow, PhoneTop } from './PhoneTop'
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
  const back = table?.back ?? (readOnly ? null : { href: href.roster, label: 'All characters' })
  return (
    <PhoneTop
      back={back}
      name={
        <>
          <h1>
            {callName(c)} {c.private && !readOnly && <small className="private">Private</small>}
          </h1>
          <p>{classLine(d) || 'No class yet'}</p>
        </>
      }
      after={
        <>
          <Seal level={d.level} tier={d.tier} />
          <Artwork c={c} readOnly={readOnly} small={at('story')} />
        </>
      }
      label="Sheet pages"
      tabs={pages.map(([id, label]) => ({
        key: id,
        href: at(id),
        here: page === id,
        children: label
      }))}
      over={over}
    >
      {(!over || passed) && <Counters desk={desk} dying={dying} />}
    </PhoneTop>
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
  const counters: readonly (readonly [string, Counter, number])[] = [
    ['HP', 'hp', d.hp?.value ?? 0],
    ['Stress', 'stress', d.stress.value],
    ['Armor', 'armor', d.armorScore.value],
    ['Hope', 'hope', d.hopeMax]
  ]
  const shown = counters.find(([, key]) => key === open)
  const major = `Major ${d.major.value}, Severe ${d.severe.value}`
  return (
    <PhoneRow>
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
    </PhoneRow>
  )
}
