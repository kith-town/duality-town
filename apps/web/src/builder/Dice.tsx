/**
 * The sheet's dice: a Dice button in the sheet's name bar (and in its compact bar
 * once that has scrolled away), opening one tray in the corner of the screen.
 *
 * A trait, a weapon or a card asks for a roll; the tray shows what goes into it,
 * takes the choices made at the table (an Experience for a Hope, advantage, a
 * reaction roll), rolls, and marks the sheet with what the roll gives. The last
 * rolls of the session stay listed underneath.
 */

import { roll } from '@randsum/roller'
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useMemo, useRef, useState } from 'react'
import { type Character, type Derived, type Play, signed } from './character'
import { borrowable, type Gift, giftsFrom, type Party, rallyDie, tagTeam } from './party'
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
    <Button native>
      <button
        type="button"
        className={className}
        tabIndex={tabbable ? 0 : -1}
        aria-label={log[0] ? `Roll, last roll ${log[0].result}` : 'Roll'}
        title="2d12 Duality dice: a Hope die and a Fear die"
        onClick={onOpen}
      >
        <DieGlyph />
        <span className="dice-word">Roll</span>
        {log[0] && <small>{log[0].result}</small>}
      </button>
    </Button>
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
  party,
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
  /** The campaign's other characters, when this one is assigned to a campaign. */
  party?: Party | null
}) {
  const [exps, setExps] = useState<number[]>([])
  /** An ally's Experience, through Found Family, a Communion Relic or their Tactician. */
  const [borrow, setBorrow] = useState<string | null>(null)
  /** A Rally Die from a Bard in the party: the Bard's account. */
  const [rallier, setRallier] = useState<string | null>(null)
  /** The ally a Tag Team Roll is made with: their account. */
  const [partner, setPartner] = useState<string | null>(null)
  const [advantage, setAdvantage] = useState<Advantage>(null)
  const [reaction, setReaction] = useState(false)
  const [other, setOther] = useState(0)
  const [rolled, setRolled] = useState<{
    roll: Duality
    advantage: Advantage
    changes: string[]
    reaction: boolean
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
    setBorrow(null)
    setRallier(null)
    setPartner(null)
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
  const allies = party?.allies ?? []
  const gifts = useMemo(() => giftsFrom(party?.allies ?? []), [party])
  const borrowed = party ? borrowable(c, d, allies) : []
  const lent = borrowed.find((b) => b.key === borrow) ?? null
  const rallies = gifts.filter((g) => g.rule.moment === 'rally')
  const rallyFrom = rallies.find((g) => g.ally.account === rallier)
  const rally = rallyFrom ? rallyDie(rallyFrom.ally.c) : null
  const team = allies.find((a) => a.account === partner) ?? null
  const teamTerms = team ? tagTeam(c, d, team) : null
  /** Hope this roll spends before it is rolled. */
  const cost = chosen.length + (lent ? 1 : 0) + (teamTerms?.cost ?? 0)
  const modifier =
    current.parts.reduce((n, p) => n + p.value, 0) +
    chosen.reduce((n, e) => n + e.value, 0) +
    (lent?.value ?? 0) +
    other

  const doRoll = () => {
    const rallied = rally ? roll(`1d${rally}`).total : 0
    const r = rollDuality(modifier + rallied, advantage)
    const gain = gains(r.outcome, reaction)
    const spent = cost
    const hope = Math.max(0, Math.min(d.hopeMax, c.play.hope - spent + gain.hope))
    const stress = Math.max(0, c.play.stress - gain.stress)
    const teamName = team ? team.c.name || team.player : ''
    const used = [
      ...(c.play.used ?? []),
      ...(lent?.use ? [lent.use] : []),
      ...(teamTerms?.use ? [teamTerms.use] : []),
    ]
    const changes = [
      ...(chosen.length
        ? [`${chosen.length} Hope spent on ${chosen.map((e) => e.name).join(' and ')}`]
        : []),
      ...(lent ? [`A Hope spent on ${lent.ally}'s ${lent.name} (${lent.via})`] : []),
      ...(rally ? [`Rally Die d${rally}: ${signed(rallied)}`] : []),
      ...(team && teamTerms
        ? [
            `Tag Team with ${teamName}: ${teamTerms.cost} Hope spent. They roll too; choose one roll for both`,
          ]
        : []),
      ...(gain.hope
        ? [c.play.hope - spent >= d.hopeMax ? 'Hope is already full' : 'Gained a Hope']
        : []),
      ...(team && r.outcome !== 'fear' ? [`${teamName} gains a Hope too, on their sheet`] : []),
      ...(gain.stress && c.play.stress > 0 ? ['Cleared a Stress'] : []),
      ...(r.outcome === 'fear' && !reaction
        ? [team ? 'The GM gains a Fear for each of you (2)' : 'The GM gains a Fear']
        : []),
      ...(reaction ? ['Reaction roll: no Hope or Fear'] : []),
    ]
    mark({ hope, stress, ...(used.length !== (c.play.used ?? []).length ? { used } : {}) })
    setRolled({ roll: r, advantage, changes, reaction })
    setDamage(null)
    keep({
      label: team ? `${current.label} (Tag Team)` : current.label,
      result: headline(r),
      detail: dualityDetail(r, advantage),
      tone: r.outcome,
    })
  }
  /** The allies whose features can still change this result. */
  const helpers = rolled ? helpersFor(gifts, rolled.roll, rolled.reaction) : []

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
        <Button native>
          <button type="button" className="dice-close" aria-label="Close the dice" onClick={close}>
            ×
          </button>
        </Button>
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
          {helpers.length > 0 && (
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
          )}
          {shownDamage}
          <div className="dice-actions">
            {current.damage && !damage && (
              <Button native>
                <button type="button" className="btn" onClick={doDamage}>
                  Roll damage {current.damage.notation}
                </button>
              </Button>
            )}
            <Button native variant="quiet">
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
            </Button>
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
                  <Button native key={e.index}>
                    <button
                      type="button"
                      className="facet"
                      aria-pressed={on}
                      disabled={!on && cost >= c.play.hope}
                      onClick={() =>
                        setExps(on ? exps.filter((i) => i !== e.index) : [...exps, e.index])
                      }
                    >
                      {e.name} {signed(e.value)}
                    </button>
                  </Button>
                )
              })}
            </fieldset>
          )}
          {borrowed.length > 0 && (
            <fieldset className="dice-opts">
              <legend>
                An ally's Experience <small>a Hope, one at a time</small>
              </legend>
              {borrowed.map((b) => {
                const on = borrow === b.key
                return (
                  <Button native key={b.key}>
                    <button
                      type="button"
                      className="facet"
                      aria-pressed={on}
                      disabled={!on && (cost >= c.play.hope || (!!lent && !on))}
                      title={
                        b.via === 'Tactician'
                          ? `When ${b.ally} Helps you (their Tactician)`
                          : `${b.via}: once per rest`
                      }
                      onClick={() => setBorrow(on ? null : b.key)}
                    >
                      {b.name} {signed(b.value)} <small>{b.ally}</small>
                    </button>
                  </Button>
                )
              })}
            </fieldset>
          )}
          {(rallies.length > 0 || allies.length > 0) && (
            <fieldset className="dice-opts">
              <legend>With the party</legend>
              {rallies.map((g) => {
                const sides = rallyDie(g.ally.c)
                const on = rallier === g.ally.account
                return (
                  <Button native key={g.ally.account}>
                    <button
                      type="button"
                      className="facet"
                      aria-pressed={on}
                      title={`Spend the Rally Die ${g.ally.c.name || g.ally.player} gave you: it is added to the roll`}
                      onClick={() => setRallier(on ? null : g.ally.account)}
                    >
                      Rally Die d{sides} <small>{g.ally.c.name || g.ally.player}</small>
                    </button>
                  </Button>
                )
              })}
              {allies.map((a) => {
                const t = tagTeam(c, d, a)
                const on = partner === a.account
                const name = a.c.name || a.player
                return (
                  <Button native key={a.account}>
                    <button
                      type="button"
                      className="facet"
                      aria-pressed={on}
                      disabled={!on && (!t.use || cost + t.cost > c.play.hope || !!partner)}
                      title={
                        t.use
                          ? `Tag Team Roll with ${name}: ${t.cost} Hope`
                          : 'Your Tag Team Rolls this session are spent'
                      }
                      onClick={() => setPartner(on ? null : a.account)}
                    >
                      Tag Team: {name} <small>{t.cost} Hope</small>
                    </button>
                  </Button>
                )
              })}
            </fieldset>
          )}
          <fieldset className="dice-opts">
            <legend>Roll with</legend>
            {(['advantage', 'disadvantage'] as const).map((a) => (
              <Button native key={a}>
                <button
                  type="button"
                  className="facet"
                  aria-pressed={advantage === a}
                  onClick={() => setAdvantage(advantage === a ? null : a)}
                >
                  {a === 'advantage' ? 'Advantage' : 'Disadvantage'}
                </button>
              </Button>
            ))}
            <Button native>
              <button
                type="button"
                className="facet"
                aria-pressed={reaction}
                title="A reaction roll gains no Hope and gives the GM no Fear"
                onClick={() => setReaction(!reaction)}
              >
                Reaction roll
              </button>
            </Button>
          </fieldset>
          {shownDamage}
          <div className="dice-actions">
            <Button native>
              <button type="button" className="btn" ref={go} onClick={doRoll}>
                Roll 2d12{modifier ? signed(modifier) : ''}
                {rally ? ` + d${rally}` : ''}
              </button>
            </Button>
            {current.damage && (
              <Button native variant="quiet">
                <button type="button" className="btn ghost" onClick={doDamage}>
                  Damage only
                </button>
              </Button>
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

/**
 * After a roll, the allies' features that can still change it (SRD 2.0): on
 * Fear, Hallowed Aura; after any action roll, Luckbender, Reassurance and
 * Adjust Reality; if it fails, Witch's Charm and Support Tank. The tray does
 * not know the Difficulty, so a failure's helpers say "If it fails".
 */
export function helpersFor(
  gifts: Gift[],
  r: Pick<Duality, 'outcome'>,
  reaction: boolean,
): { gift: Gift; when: string }[] {
  if (r.outcome === 'critical') return []
  const out: { gift: Gift; when: string }[] = []
  for (const g of gifts) {
    const anyRoll = g.rule.name === 'Adjust Reality' || g.rule.name === 'Support Tank'
    if (reaction && !anyRoll) continue
    if (g.rule.moment === 'fear' && r.outcome === 'fear') out.push({ gift: g, when: g.rule.gives })
    if (g.rule.moment === 'roll') out.push({ gift: g, when: g.rule.gives })
    if (g.rule.moment === 'fail') out.push({ gift: g, when: `If it fails: ${g.rule.gives}` })
  }
  return out
}

/** Our split d12, as the site's mark draws it. */
export function DieGlyph() {
  return (
    <svg className="die-glyph" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 1.5 15 3.1 18.1 7.4V12.6L15 16.9 10 18.5 5 16.9 1.9 12.6V7.4L5 3.1z" />
    </svg>
  )
}
