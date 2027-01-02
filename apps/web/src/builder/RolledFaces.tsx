/** How the dice tray shows a roll: its faces, its words for the log, and the log itself. */
import type { ReactNode } from 'react'
import type { helpersFor } from './helpers'
import { Md } from './marks'
import { nameOf } from './party'
import type { RollLog } from './rollLog'
import { type Advantage, type Damage, type Duality, headline } from './rolls'
import { signed } from './stats'

export const dualityDetail = (r: Duality, advantage: Advantage) =>
  [
    `Hope ${r.hope}`,
    `Fear ${r.fear}`,
    ...(advantage
      ? [`${advantage === 'advantage' ? 'Advantage' : 'Disadvantage'} ${signed(r.die)}`]
      : []),
    ...(r.modifier ? [`Modifier ${signed(r.modifier)}`] : [])
  ].join(', ') + (r.outcome === 'critical' ? `, total ${r.total}` : '')

export const damageDetail = (d: Damage) =>
  [
    d.rolled.map(x => `d${x.sides}: ${x.value}`).join(', '),
    ...(d.dropped ?? []).map(x => `dropped d${x.sides}: ${x.value}`),
    ...(d.flat ? [signed(d.flat)] : []),
    ...(d.critical ? [`+${d.critical} critical`] : [])
  ].join(', ')

/** The result in words, with each die as it fell: its number over what it is. */
export function RolledFaces({ roll, advantage }: { roll: Duality; advantage: Advantage }) {
  return (
    <>
      <p className={`dice-result ${roll.outcome}`}>{headline(roll)}</p>
      <ul className="faces">
        <Face name="Hope" className="hope">
          {roll.hope}
        </Face>
        <Face name="Fear" className="fear">
          {roll.fear}
        </Face>
        {advantage && (
          <Face name={advantage === 'advantage' ? 'Advantage' : 'Disadvantage'}>
            {signed(roll.die)}
          </Face>
        )}
        <Face name="Modifier">{signed(roll.modifier)}</Face>
        <Face name="Total" className="total">
          {roll.total}
        </Face>
      </ul>
    </>
  )
}

function Face({
  name,
  className = '',
  children
}: {
  name: string
  className?: string
  children: ReactNode
}) {
  return (
    <li className={`face ${className}`.trim()}>
      <b className="num">{children}</b>
      <small>{name}</small>
    </li>
  )
}

/** What the roll marked on the sheet, with a way back while nothing has been marked since. */
export function RollMarks({
  changes,
  undone,
  newest,
  undo
}: {
  changes: string[]
  undone: boolean
  newest: boolean
  undo: (() => void) | null
}) {
  if (undone) return <p className="dice-tell">Undone: the sheet is as it was before this roll.</p>
  return (
    <p className="dice-tell">
      {changes.join('. ')}.{' '}
      {newest && undo && (
        <button type="button" className="lnk dice-undo" onClick={undo}>
          Undo
        </button>
      )}
    </p>
  )
}

/** At the tray's foot: the session's rolls, or under a result who rolled the dice. */
export function RollFoot({ log, credit }: { log: RollLog['log']; credit: boolean }) {
  return (
    <>
      {log.length > 0 && (
        <details className="dice-log">
          <summary>Rolls this session ({log.length})</summary>
          <ol>
            {log.map(e => (
              <li key={e.id} className={e.tone}>
                <span>{e.label}</span>
                <b>{e.result}</b>
                <small>{e.detail}</small>
              </li>
            ))}
          </ol>
        </details>
      )}
      {credit && (
        <p className="dice-credit">
          Dice by{' '}
          <a href="https://randsum.dev" rel="noopener">
            RANDSUM
          </a>
        </p>
      )}
    </>
  )
}

/** The allies whose features can still change the result. */
export function PartyHelp({ helpers }: { helpers: ReturnType<typeof helpersFor> }) {
  if (!helpers.length) return null
  return (
    <div className="dice-allies">
      <h3>The party can step in</h3>
      <ul>
        {helpers.map(g => (
          <li key={`${g.ally.account}:${g.rule.name}`} className={g.blocked ? 'off' : ''}>
            <b>
              {nameOf(g)}: {g.rule.name}
            </b>
            <span>
              <Md inline text={g.text} />
              {g.rule.hope && ` Costs ${nameOf(g)} ${g.rule.hope} Hope.`}
              {g.blocked ? ` (${g.blocked})` : ''}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
