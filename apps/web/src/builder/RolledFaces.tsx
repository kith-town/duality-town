/** How the dice tray shows a roll: its faces, its words for the log, and the log itself. */
import { Button } from 'kithtown/ui/react/button'
import type { helpersFor } from './helpers'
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
  ].join(' · ') + (r.outcome === 'critical' ? ` · total ${r.total}` : '')

export const damageDetail = (d: Damage) =>
  [
    d.rolled.map(x => `d${x.sides}: ${x.value}`).join(', '),
    ...(d.dropped ?? []).map(x => `dropped d${x.sides}: ${x.value}`),
    ...(d.flat ? [signed(d.flat)] : []),
    ...(d.critical ? [`+${d.critical} critical`] : [])
  ].join(' · ')

/** The result in words, with each die as it fell. */
export function RolledFaces({ roll, advantage }: { roll: Duality; advantage: Advantage }) {
  return (
    <>
      <p className={`dice-result ${roll.outcome}`}>{headline(roll)}</p>
      <p className="dice-faces">
        <span className="face hope">
          <small>Hope</small>
          {roll.hope}
        </span>
        <span className="face fear">
          <small>Fear</small>
          {roll.fear}
        </span>
        {advantage && (
          <span className="face">
            <small>{advantage === 'advantage' ? 'Adv' : 'Dis'}</small>
            {signed(roll.die)}
          </span>
        )}
        <span className="face flat">
          <small>Mod</small>
          {signed(roll.modifier)}
        </span>
        <span className="face total">
          <small>Total</small>
          {roll.total}
        </span>
      </p>
    </>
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
        <Button native>
          <button type="button" className="as-link dice-undo" onClick={undo}>
            Undo
          </button>
        </Button>
      )}
    </p>
  )
}

/** The session's rolls, and who rolled the dice. */
export function RollFoot({ log }: { log: RollLog['log'] }) {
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
      <p className="dice-credit">
        Rolled with 👹 with{' '}
        <a href="https://randsum.dev" rel="noopener">
          RANDSUM
        </a>
      </p>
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
        {helpers.map(({ gift: g, when }) => (
          <li key={`${g.ally.account}:${g.rule.name}`} className={g.blocked ? 'off' : ''}>
            <b>
              {g.ally.c.name || g.ally.player}: {g.rule.name}
            </b>
            <span>
              {when}
              {g.blocked ? ` (${g.blocked})` : ''}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
