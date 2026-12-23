/**
 * The bar a phone has once the dark half has scrolled away: what is marked in a fight, and the
 * sheet's pages.
 */
import type { MouseEvent } from 'react'
import type { Desk } from './desk'
import type { SheetPage } from './store'
import { Stepper } from './Vitals'

/** Shows the page from its first line: its tabs come to the top, and the bar makes way for them. */
const toStart = (e: MouseEvent) => {
  // To a new tab or window: this page stays where it is.
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  requestAnimationFrame(() => {
    const tabs = document.querySelector('.sheet-bar .sheet-tabs')
    tabs?.scrollIntoView()
    // The bar goes with the pressed link in it: its place is kept on the same tab.
    tabs?.querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true })
  })
}

export function QuickBar({
  desk: { c, d, play, readOnly },
  pages,
  page,
  at
}: {
  desk: Desk
  pages: readonly (readonly [SheetPage, string])[]
  page: SheetPage
  at: (p: SheetPage) => string
}) {
  const marks = [
    ['HP', 'hp', d.hp?.value ?? 0],
    ['Stress', 'stress', d.stress.value],
    ['Armor', 'armor', d.armorScore.value],
    ['Hope', 'hope', d.hopeMax]
  ] as const
  return (
    <div className="quickbar">
      <fieldset className="ro-lock" disabled={readOnly} aria-label="Marks">
        <span className="qb-fixed">
          <span>
            <b>{d.evasion?.value ?? '–'}</b> Evasion
          </span>
          <span>
            <b>
              {d.major.value} / {d.severe.value}
            </b>{' '}
            Major / Severe
          </span>
        </span>
        {marks.map(([label, key, max]) => (
          <Stepper
            key={key}
            label={label}
            value={c.play[key]}
            max={max}
            onChange={n => play({ [key]: n })}
            hope={key === 'hope'}
          />
        ))}
      </fieldset>
      <nav className="sheet-tabs" aria-label="Pages">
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
    </div>
  )
}
