/**
 * The bar the kit shows once the top has scrolled away: the name, what is marked in a
 * fight, the sheet's pages and Edit.
 */
import type { MouseEvent } from 'react'
import type { Character, Derived } from './character'
import type { PlayFn } from './Sheet'
import type { SheetPage } from './store'
import { Stepper } from './Vitals'

/** Shows the page from its first line: its tabs come to the top, and the bar makes way for them. */
const toStart = (e: MouseEvent) => {
  // To a new tab or window: this page stays where it is.
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  requestAnimationFrame(() => {
    const tabs = document.querySelector('.sheet-tabs')
    tabs?.scrollIntoView()
    // The bar goes with the pressed link in it: its place is kept on the same tab.
    tabs?.querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true })
  })
}

export function QuickBar({
  c,
  d,
  play,
  pages,
  page,
  at,
  edit
}: {
  c: Character
  d: Derived
  play: PlayFn
  pages: readonly (readonly [SheetPage, string])[]
  page: SheetPage
  at: (p: SheetPage) => string
  edit?: string | undefined
}) {
  return (
    <div className="quickbar">
      <span className="qb-fixed">
        <b className="qb-name">{c.name || 'Unnamed'}</b>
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
      <Stepper label="HP" value={c.play.hp} max={d.hp?.value ?? 0} onChange={hp => play({ hp })} />
      <Stepper
        label="Stress"
        value={c.play.stress}
        max={d.stress.value}
        onChange={stress => play({ stress })}
      />
      <Stepper
        label="Armor"
        value={c.play.armor}
        max={d.armorScore.value}
        onChange={armor => play({ armor })}
      />
      <Stepper
        label="Hope"
        value={c.play.hope}
        max={d.hopeMax}
        onChange={hope => play({ hope })}
        hope
      />
      <nav className="qb-pages" aria-label="Pages">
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
        {edit && (
          <a className="qb-edit" href={edit}>
            Edit
          </a>
        )}
      </nav>
    </div>
  )
}
