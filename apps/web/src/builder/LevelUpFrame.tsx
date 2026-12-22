/** The sheet's frame, worn by the level up (`LevelUp.tsx`). */

import { Sheet as KitSheet } from 'kithtown/ui/react/sheet'
import { StatRow } from 'kithtown/ui/react/stat-row'
import type { ReactNode } from 'react'
import { Artwork } from './Artwork'
import { type Character, type Derived, TRAITS } from './character'
import { cap } from './marks'
import { signed } from './stats'
import { href } from './store'

/**
 * The sheet's frame around the level up: its band, with the level going up,
 * and its two stat rows, showing `after` and marking what differs from `now`.
 */
export function Frame({
  c,
  now,
  after,
  to,
  lines,
  nav,
  actions,
  children
}: {
  c: Character
  now: Derived
  after: Derived
  to?: number
  lines: string
  nav?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  const level = to ? to - 1 : now.level
  const vitals: [string, number, number][] = [
    ['Evasion', now.evasion?.value ?? 0, after.evasion?.value ?? 0],
    ['Hit Points', now.hp?.value ?? 0, after.hp?.value ?? 0],
    ['Stress', now.stress.value, after.stress.value],
    ['Major', now.major.value, after.major.value],
    ['Severe', now.severe.value, after.severe.value],
    ['Proficiency', now.proficiency, after.proficiency]
  ]
  return (
    <KitSheet className="sheet lvl" railLabel="Level up">
      <header slot="head" className="sheet-ident">
        {c.portrait && <Artwork c={c} readOnly />}
        <a className="back" href={href.sheet(c.id)} aria-label="Back to the sheet">
          ‹
        </a>
        <span className="sheet-level" title={to ? `Level ${level} to ${to}` : `Level ${level}`}>
          {to && (
            <>
              <b className="was">{level}</b>
              <span aria-hidden="true">›</span>
            </>
          )}
          <b>{to ?? level}</b>
          <span className="sr-only">{to ? `Level ${level} to ${to}` : 'Level'}</span>
        </span>
        <div className="sheet-name">
          <h1>{c.name || 'Unnamed'}</h1>
        </div>
        <p className="sheet-lines">
          <span>{lines}</span>
          <span>
            {[after.subclass?.name, after.cls?.name].filter(Boolean).join(' ') || 'No class yet'}
            {` · Tier ${after.tier}`}
          </span>
        </p>
      </header>
      {nav}
      {actions && (
        <span slot="actions" className="sheet-actions">
          {actions}
        </span>
      )}
      <div slot="stats" className="top-stats">
        <StatRow tiles label="Traits after this level" className="traits">
          {TRAITS.map(t => {
            const was = now.traits[t]?.value
            const value = after.traits[t]?.value
            const up = was !== value
            const shown = value === undefined ? '–' : signed(value)
            return (
              <div key={t} className={`tstat${up ? ' lvl-up' : ''}`}>
                <span className="tstat-num">
                  <small>{shown.slice(0, 1)}</small>
                  {shown.slice(1)}
                </span>
                <span className="tstat-label">
                  <b>
                    <span className="full">{cap(t)}</span>
                    <abbr title={cap(t)}>{t.slice(0, 3)}</abbr>
                  </b>
                  <small>{up && was !== undefined ? `was ${signed(was)}` : '\u00a0'}</small>
                </span>
              </div>
            )
          })}
        </StatRow>
      </div>
      <div slot="stats">
        <StatRow className="vitals-row lvl-vitals" label="What a fight uses, after this level">
          {vitals.map(([label, was, value]) => (
            <span key={label} className={`lvl-vital${was !== value ? ' lvl-up' : ''}`}>
              <b>{value}</b>
              <span>
                {label}
                {was !== value && <small>was {was}</small>}
              </span>
            </span>
          ))}
        </StatRow>
      </div>
      {children}
    </KitSheet>
  )
}
