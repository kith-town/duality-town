/**
 * The sheet's dice: a Dice button in the sheet's name bar (and in its compact bar
 * once that has scrolled away), opening one tray in the corner of the screen.
 *
 * A trait, a weapon or a card asks for a roll; the tray shows what goes into it,
 * takes the choices made at the table (an Experience for a Hope, advantage, a
 * reaction roll), rolls, and marks the sheet with what the roll gives. The last
 * rolls of the session stay listed underneath.
 */
import { useEffect, useRef, useState } from 'react'
import { type Character, type Derived, type Play, signed } from './character'
import {
  type Advantage,
  type Damage,
  type Duality,
  gains,
  headline,
  rollDamage,
  rollDuality,
} from './rolls'

/** What a place on the sheet asks the tray to roll. */
export type RollAsk = {
  /** "Agility", "Longsword attack", "Spellcast: Book of Ava". */
  label: string
  /** What the sheet adds, part by part. Empty for a bare roll. */
  parts: { label: string; value: number }[]
  /** An attack's damage: rolled after the attack, on request. */
  damage?: { notation: string; type: string }
  /** Experiences to offer in place of the character's own: a companion's. */
  experiences?: { index: number; name: string; value: number }[]
}

type Entry = {
  id: number
  label: string
  result: string
  detail: string
  tone: 'hope' | 'fear' | 'critical' | 'damage'
}

const KEEP = 20
const logKey = (id: string) => `duality.rolls.${id}`

function readLog(id: string): Entry[] {
  try {
    const raw = sessionStorage.getItem(logKey(id))
    return raw ? (JSON.parse(raw) as Entry[]) : []
  } catch {
    return []
  }
}

/** The session's rolls for a character, newest first, kept in sessionStorage. */
export function useRollLog(id: string) {
  const [log, setLog] = useState<Entry[]>(() => readLog(id))
  const keep = (entry: Omit<Entry, 'id'>) =>
    setLog((old) => {
      const next = [{ ...entry, id: Date.now() + Math.random() }, ...old].slice(0, KEEP)
      try {
        sessionStorage.setItem(logKey(id), JSON.stringify(next))
      } catch {
        // A full or blocked store only costs the log.
      }
      return next
    })
  return { log, keep }
}
export type RollLog = ReturnType<typeof useRollLog>

/** Opens the tray from a fixed place on the sheet; shows the last result. */
export function DiceButton({
  log,
  onOpen,
  className = 'btn dice-btn',
  tabbable = true,
}: {
  log: RollLog['log']
  onOpen: () => void
  className?: string
  tabbable?: boolean
}) {
  return (
    <button
      type="button"
      className={className}
      tabIndex={tabbable ? 0 : -1}
      aria-label={log[0] ? `Dice, last roll ${log[0].result}` : 'Dice'}
      onClick={onOpen}
    >
      <DieGlyph />
      <span className="dice-word">Dice</span>
      {log[0] && <small>{log[0].result}</small>}
    </button>
  )
}

const dualityDetail = (r: Duality, advantage: Advantage) =>
  [
    `Hope ${r.hope}`,
    `Fear ${r.fear}`,
    ...(advantage
      ? [`${advantage === 'advantage' ? 'Advantage' : 'Disadvantage'} ${signed(r.die)}`]
      : []),
    ...(r.modifier ? [`Modifier ${signed(r.modifier)}`] : []),
  ].join(' · ') + (r.outcome === 'critical' ? ` · total ${r.total}` : '')

const damageDetail = (d: Damage) =>
  [
    d.rolled.map((x) => `d${x.sides}: ${x.value}`).join(', '),
    ...(d.flat ? [signed(d.flat)] : []),
    ...(d.critical ? [`+${d.critical} critical`] : []),
  ].join(' · ')

export function DiceTray({
  c,
  d,
  ask,
  setAsk,
  mark,
  open,
  setOpen,
  rolls: { log, keep },
}: {
  c: Character
  d: Derived
  ask: RollAsk | null
  setAsk: (ask: RollAsk | null) => void
  /** Marks the sheet, as one step Undo can take back. */
  mark: (patch: Partial<Play>) => void
  open: boolean
  setOpen: (open: boolean) => void
  rolls: RollLog
}) {
  const [exps, setExps] = useState<number[]>([])
  const [advantage, setAdvantage] = useState<Advantage>(null)
  const [reaction, setReaction] = useState(false)
  const [other, setOther] = useState(0)
  const [rolled, setRolled] = useState<{
    roll: Duality
    advantage: Advantage
    changes: string[]
  } | null>(null)
  const [damage, setDamage] = useState<Damage | null>(null)
  const go = useRef<HTMLButtonElement>(null)

  // A new ask opens the tray with a clean slate.
  useEffect(() => {
    if (!ask) return
    setOpen(true)
    setExps([])
    setAdvantage(null)
    setReaction(false)
    setOther(0)
    setRolled(null)
    setDamage(null)
    go.current?.focus()
  }, [ask])

  const close = () => {
    setOpen(false)
    setAsk(null)
    setRolled(null)
  }

  const current: RollAsk = ask ?? { label: 'Duality Roll', parts: [] }
  const offered = (current.experiences ?? d.experiences).filter((e) => e.name)
  const chosen = offered.filter((e) => exps.includes(e.index))
  const modifier =
    current.parts.reduce((n, p) => n + p.value, 0) + chosen.reduce((n, e) => n + e.value, 0) + other

  const doRoll = () => {
    const r = rollDuality(modifier, advantage)
    const gain = gains(r.outcome, reaction)
    const spent = chosen.length
    const hope = Math.max(0, Math.min(d.hopeMax, c.play.hope - spent + gain.hope))
    const stress = Math.max(0, c.play.stress - gain.stress)
    const changes = [
      ...(spent ? [`${spent} Hope spent on ${chosen.map((e) => e.name).join(' and ')}`] : []),
      ...(gain.hope
        ? [c.play.hope - spent >= d.hopeMax ? 'Hope is already full' : 'Gained a Hope']
        : []),
      ...(gain.stress && c.play.stress > 0 ? ['Cleared a Stress'] : []),
      ...(r.outcome === 'fear' && !reaction ? ['The GM gains a Fear'] : []),
      ...(reaction ? ['Reaction roll: no Hope or Fear'] : []),
    ]
    mark({ hope, stress })
    setRolled({ roll: r, advantage, changes })
    setDamage(null)
    keep({
      label: current.label,
      result: headline(r),
      detail: dualityDetail(r, advantage),
      tone: r.outcome,
    })
  }

  const doDamage = () => {
    if (!current.damage) return
    const dmg = rollDamage(current.damage.notation, rolled?.roll.outcome === 'critical')
    if (!dmg) return
    setDamage(dmg)
    keep({
      label: `${current.label.replace(/ attack$/, '')} damage`,
      result: `${dmg.total} ${current.damage.type}`,
      detail: damageDetail(dmg),
      tone: 'damage',
    })
  }

  const shownDamage = damage && current.damage && (
    <p className="dice-damage" aria-live="polite">
      <b>
        {damage.total} {current.damage.type}
      </b>{' '}
      damage <span>{damageDetail(damage)}</span>
    </p>
  )

  if (!open) return null

  return (
    <section className="dice" aria-label="Dice">
      <header className="dice-head">
        <DieGlyph />
        <h2>{current.label}</h2>
        <button type="button" className="dice-close" aria-label="Close the dice" onClick={close}>
          ×
        </button>
      </header>

      {rolled ? (
        <div className="dice-body" aria-live="polite">
          <p className={`dice-result ${rolled.roll.outcome}`}>{headline(rolled.roll)}</p>
          <p className="dice-faces">
            <span className="face hope">
              <small>Hope</small>
              {rolled.roll.hope}
            </span>
            <span className="face fear">
              <small>Fear</small>
              {rolled.roll.fear}
            </span>
            {rolled.advantage && (
              <span className="face">
                <small>{rolled.advantage === 'advantage' ? 'Adv' : 'Dis'}</small>
                {signed(rolled.roll.die)}
              </span>
            )}
            <span className="face flat">
              <small>Mod</small>
              {signed(rolled.roll.modifier)}
            </span>
            <span className="face total">
              <small>Total</small>
              {rolled.roll.total}
            </span>
          </p>
          {rolled.changes.length > 0 && (
            <ul className="dice-changes">
              {rolled.changes.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          {shownDamage}
          <div className="dice-actions">
            {current.damage && !damage && (
              <button type="button" className="btn" onClick={doDamage}>
                Roll damage {current.damage.notation}
              </button>
            )}
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setRolled(null)
                setDamage(null)
              }}
            >
              Roll again
            </button>
          </div>
        </div>
      ) : (
        <div className="dice-body">
          <ul className="dice-parts">
            <li>
              <span>Duality Dice</span>
              <b>2d12</b>
            </li>
            {current.parts.map((p) => (
              <li key={p.label}>
                <span>{p.label}</span>
                <b>{signed(p.value)}</b>
              </li>
            ))}
            <li>
              <label htmlFor="dice-other">Other modifier</label>
              <input
                id="dice-other"
                type="number"
                inputMode="numeric"
                value={other}
                onChange={(e) => setOther(Math.trunc(Number(e.target.value)) || 0)}
              />
            </li>
          </ul>
          {offered.length > 0 && (
            <fieldset className="dice-opts">
              <legend>
                Experiences <small>a Hope each, {c.play.hope} held</small>
              </legend>
              {offered.map((e) => {
                const on = exps.includes(e.index)
                return (
                  <button
                    key={e.index}
                    type="button"
                    className="facet"
                    aria-pressed={on}
                    disabled={!on && exps.length >= c.play.hope}
                    onClick={() =>
                      setExps(on ? exps.filter((i) => i !== e.index) : [...exps, e.index])
                    }
                  >
                    {e.name} {signed(e.value)}
                  </button>
                )
              })}
            </fieldset>
          )}
          <fieldset className="dice-opts">
            <legend>Roll with</legend>
            {(['advantage', 'disadvantage'] as const).map((a) => (
              <button
                key={a}
                type="button"
                className="facet"
                aria-pressed={advantage === a}
                onClick={() => setAdvantage(advantage === a ? null : a)}
              >
                {a === 'advantage' ? 'Advantage' : 'Disadvantage'}
              </button>
            ))}
            <button
              type="button"
              className="facet"
              aria-pressed={reaction}
              title="A reaction roll gains no Hope and gives the GM no Fear"
              onClick={() => setReaction(!reaction)}
            >
              Reaction roll
            </button>
          </fieldset>
          {shownDamage}
          <div className="dice-actions">
            <button type="button" className="btn" ref={go} onClick={doRoll}>
              Roll 2d12{modifier ? signed(modifier) : ''}
            </button>
            {current.damage && (
              <button type="button" className="btn ghost" onClick={doDamage}>
                Damage only
              </button>
            )}
          </div>
        </div>
      )}

      {log.length > 0 && (
        <details className="dice-log" open={!ask && !rolled}>
          <summary>Rolls this session ({log.length})</summary>
          <ol>
            {log.map((e) => (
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
    </section>
  )
}

/** Our split d12, as the site's mark draws it. */
export function DieGlyph() {
  return (
    <svg className="die-glyph" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 1.5 15 3.1 18.1 7.4V12.6L15 16.9 10 18.5 5 16.9 1.9 12.6V7.4L5 3.1z" />
    </svg>
  )
}
