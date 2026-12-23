/**
 * One adversary on the run screen. What is marked on it comes first: its Hit Points and Stress, what
 * a hit marks, its conditions. Then what it does: its attack with the dice, and under that what the
 * GM keeps on it (tokens, a note) and the rest of its stat block, which open there.
 */
import { roll } from '@randsum/roller'
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { Block } from '../builder/Block'
import { CONDITIONS } from '../builder/character'
import { Track } from '../builder/marks'
import type { Advantage } from '../builder/rolls'
import { useRoll } from '../builder/useRoll'
import type { Combatant, Encounter } from './campaign'
import { type Adversary, pageOf } from './data'
import {
  attackDamage,
  hitBands,
  hpOf,
  isDown,
  minionLine,
  playable,
  rollAttackDamage,
  rollModifier,
  stressOf,
  typeLine
} from './fight'
import { DMG, signedText } from './parts'
import { AdversaryWords } from './StatBlocks'

/** The GM's d20 (SRD 2.0 p.86): advantage keeps the higher of two, disadvantage the lower. */
export function rollD20(modifier: number, how: Advantage) {
  const dice = Array.from({ length: how ? 2 : 1 }, () => roll('1d20').total)
  const kept = how === 'disadvantage' ? Math.min(...dice) : Math.max(...dice)
  return { dice, kept, total: kept + modifier, critical: kept === 20 }
}

const D20 = { advantage: '2d20, keep the higher', disadvantage: '2d20, keep the lower' }
export const d20Dice = (how: Advantage) => (how ? D20[how] : '1d20')

type Rolled = { text: string; detail: string }

/** The sheet's threshold rail, to read: a hit marks what stands to the right of the last number it reached. */
function HitRail({ a }: { a: Adversary }) {
  const bands = hitBands(a)
  const said = bands.map(b => (b.from === null ? 'any marks 1 HP' : `${b.from} or more ${b.hp} HP`))
  return (
    <div className="thresholds" role="img" aria-label={`Damage: ${said.join(', ')}`}>
      {bands.map(b => (
        <span key={b.hp} className="th-part">
          {b.from !== null && <span className="th-num">{b.from}</span>}
          <span className="th-band">{b.hp} HP</span>
        </span>
      ))}
    </div>
  )
}

export function Fighter({
  a,
  t,
  e,
  name,
  open,
  how,
  onRolled,
  onFold,
  set
}: {
  a: Adversary
  t: Combatant
  e: Encounter
  /** Its name on the table: numbered when there are several, counted when a group. */
  name: string
  open: boolean
  /** Advantage or disadvantage picked for the next d20. */
  how: Advantage
  onRolled: () => void
  onFold: () => void
  set: (p: Partial<Combatant>) => void
}) {
  /** The last attack, kept beside the damage rolled for it. */
  const [hit, setHit] = useState<(Rolled & { critical: boolean }) | null>(null)
  const [dealt, setDealt] = useState<Rolled | null>(null)
  const minion = a.type === 'Minion'
  const damage = attackDamage(a, t, e.choices.damageBoost)
  const conditions = t.conditions ?? []
  const tokens = t.tokens ?? 0
  const marks = [
    [
      'hp',
      minion ? 'Defeated' : 'HP',
      minion ? `${name}, defeated` : `${name}'s Hit Points`,
      hpOf(a, t)
    ],
    ['stress', 'Stress', `${name}'s Stress`, stressOf(a, t)]
  ] as const

  /** Shut, a card shows the tokens and the note only when it has a use for them. */
  const counts = open || tokens > 0 || a.features.some(f => /\btokens?\b/i.test(f.text))

  const attack = useRoll(() => {
    const mod = rollModifier(a.attack.modifier)
    const r = rollD20(mod, how)
    setDealt(null)
    setHit({
      text: r.critical ? `Attack ${r.total}, critical` : `Attack ${r.total}`,
      detail: `${r.dice.join(' and ')}${mod ? ` ${signedText(mod)}` : ''}`,
      critical: r.critical
    })
    onRolled()
  })
  const hurt = useRoll(() => {
    // A second damage roll is a new hit: the critical was the first one's.
    const critical = !!hit?.critical && !dealt
    const r = rollAttackDamage(damage.dice, critical)
    if (!r) return
    if (dealt) setHit(null)
    setDealt({
      text: `${r.total} ${DMG[a.attack.damageType]} damage`,
      detail: [
        r.rolled.map(x => x.value).join(' + '),
        r.flat ? signedText(r.flat) : '',
        r.critical ? `+ ${r.critical} critical` : ''
      ]
        .filter(Boolean)
        .join(' ')
    })
  })

  return (
    <Block
      className={`rcard run-card${isDown(a, t) ? ' down' : ''}`}
      name={name}
      from={typeLine(a)}
      note={a.description}
      page={a.homebrew ? undefined : a.source.page}
      href={pageOf('adversaries', a)}
    >
      <div className="run-tracks">
        <p className="figure" title="A roll against it that meets this succeeds">
          <b className="num">{a.difficulty}</b>
          <span className="figure-name">Difficulty</span>
        </p>
        <dl className="mark-rows">
          {marks.map(
            ([kind, short, label, max]) =>
              max > 0 && (
                <div key={kind}>
                  <dt>{short}</dt>
                  <dd>
                    <Track
                      kind={kind}
                      label={label}
                      value={t[kind]}
                      max={max}
                      onChange={n => set({ [kind]: n })}
                    />
                  </dd>
                </div>
              )
          )}
        </dl>
      </div>
      {minion ? <p className="says">{minionLine(a)}</p> : <HitRail a={a} />}
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot sit inline in a row */}
      <div className="ticks" role="group" aria-label={`Conditions on ${name}`}>
        {CONDITIONS.map(x => (
          <button
            key={x}
            type="button"
            className="tick"
            aria-pressed={conditions.includes(x)}
            onClick={() =>
              set({
                conditions: conditions.includes(x)
                  ? conditions.filter(y => y !== x)
                  : [...conditions, x]
              })
            }
          >
            {x}
          </button>
        ))}
      </div>
      <div className="run-attack">
        <p>
          <b>{a.attack.name || 'Attack'}</b> {a.attack.modifier}, {a.attack.range},{' '}
          <b title={damage.halved ? 'Half its Hit Points or more are marked' : undefined}>
            {damage.dice}
          </b>{' '}
          {a.attack.direct && 'direct '}
          {DMG[a.attack.damageType]}
          {damage.halved && ', at half its Hit Points'}
        </p>
        <Button native size="sm">
          <button
            type="button"
            className="go"
            title={`${d20Dice(how)}, ${a.attack.modifier}`}
            aria-label={`Roll ${name}'s attack`}
            onClick={attack}
          >
            Attack
          </button>
        </Button>
        {playable(damage.dice) && (
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              title={`${damage.dice}${hit?.critical && !dealt ? ', critical' : ''}${e.choices.damageBoost ? '. This fight adds 1d4 (or a flat 2)' : ''}`}
              aria-label={`Roll ${name}'s damage`}
              onClick={hurt}
            >
              Damage
            </button>
          </Button>
        )}
        <button type="button" className="lnk opens" aria-expanded={open} onClick={onFold}>
          Features
        </button>
      </div>
      <output className="run-rolled">
        {[hit, dealt].map(
          (r, i) =>
            r && (
              <span key={i ? 'dealt' : 'hit'}>
                <b>{r.text}</b> <small>{r.detail}</small>{' '}
              </span>
            )
        )}
      </output>
      {(counts || t.note !== undefined) && (
        <div className="run-kept">
          {counts && (
            <span className="run-tokens">
              <span className="stepper">
                <button
                  type="button"
                  aria-label={`One token fewer on ${name}`}
                  disabled={tokens === 0}
                  onClick={() => set({ tokens: tokens - 1 })}
                >
                  −
                </button>
                <b className="num">{tokens}</b>
                <button
                  type="button"
                  aria-label={`One more token on ${name}`}
                  onClick={() => set({ tokens: tokens + 1 })}
                >
                  +
                </button>
              </span>
              {tokens === 1 ? 'token' : 'tokens'}
            </span>
          )}
          {(open || t.note !== undefined) && (
            <input
              className="run-note"
              value={t.note ?? ''}
              placeholder="Note"
              aria-label={`Note on ${name}`}
              onChange={ev => set({ note: ev.target.value })}
            />
          )}
        </div>
      )}
      {open && <AdversaryWords a={a} />}
    </Block>
  )
}
