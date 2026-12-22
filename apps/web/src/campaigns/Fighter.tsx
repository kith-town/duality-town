/**
 * One adversary on the run screen: its card in short or in full, its Hit Point
 * and Stress tracks, its attack with the dice, and what the GM keeps on it
 * (conditions, tokens, a note).
 */
import { roll } from '@randsum/roller'
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { CONDITIONS } from '../builder/character'
import { Track } from '../builder/marks'
import type { Advantage } from '../builder/rolls'
import type { Combatant, Encounter } from './campaign'
import { type Adversary, TYPE_COLOR } from './data'
import {
  attackDamage,
  hitLine,
  hpOf,
  isDown,
  playable,
  rollAttackDamage,
  rollModifier,
  stressOf,
  typeLine
} from './fight'
import { AdversaryCard, DMG, signedText } from './parts'

/** The GM's d20 (SRD 2.0 p.86): advantage keeps the higher of two, disadvantage the lower. */
export function rollD20(modifier: number, how: Advantage) {
  const dice = Array.from({ length: how ? 2 : 1 }, () => roll('1d20').total)
  const kept = how === 'disadvantage' ? Math.min(...dice) : Math.max(...dice)
  return { dice, kept, total: kept + modifier, critical: kept === 20 }
}

const D20 = { advantage: '2d20, keep the higher', disadvantage: '2d20, keep the lower' }
export const d20Dice = (how: Advantage) => (how ? D20[how] : '1d20')

type Rolled = { text: string; detail: string }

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
  const hpMax = hpOf(a, t)
  const stressMax = stressOf(a, t)
  const damage = attackDamage(a, t, e.choices.damageBoost)
  const conditions = t.conditions ?? []
  const tokens = t.tokens ?? 0

  /** Shut, a card shows the tokens and the note only when it has a use for them. */
  const counts = open || tokens > 0 || a.features.some(f => /\btokens?\b/i.test(f.text))

  const attack = () => {
    const mod = rollModifier(a.attack.modifier)
    const r = rollD20(mod, how)
    setDealt(null)
    setHit({
      text: r.critical ? `Attack ${r.total}, critical` : `Attack ${r.total}`,
      detail: `${r.dice.join(' and ')}${mod ? ` ${signedText(mod)}` : ''}`,
      critical: r.critical
    })
    onRolled()
  }
  const hurt = () => {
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
  }
  const canHurt = playable(damage.dice)

  const tracks = (
    <div className="run-tracks">
      {hpMax > 0 && (
        <div className="run-track">
          <span>{minion ? 'Defeated' : 'HP'}</span>
          <Track
            kind="hp"
            label={minion ? `${name}, defeated` : `${name}'s Hit Points`}
            value={t.hp}
            max={hpMax}
            onChange={hp => set({ hp })}
          />
        </div>
      )}
      {stressMax > 0 && (
        <div className="run-track">
          <span>Stress</span>
          <Track
            kind="stress"
            label={`${name}'s Stress`}
            value={t.stress}
            max={stressMax}
            onChange={stress => set({ stress })}
          />
        </div>
      )}
      <p className="run-line">
        <b title="Difficulty: a roll against it that meets this succeeds">Diff {a.difficulty}</b>
        <span title={minion ? undefined : 'Hit Points to mark, by the damage dealt'}>
          {!minion && 'Damage: '}
          {hitLine(a).join(' · ')}
        </span>
      </p>
      <p className="run-line">
        <span>
          <b>ATK {a.attack.modifier}</b> {a.attack.range}
        </span>
        <Button native size="sm">
          <button
            type="button"
            className="mini"
            title={`${d20Dice(how)}, ${a.attack.modifier}`}
            aria-label={`Roll ${name}'s attack`}
            onClick={attack}
          >
            Roll
          </button>
        </Button>
        <span title={damage.halved ? 'Half its Hit Points or more are marked' : undefined}>
          <b>{damage.dice}</b> {a.attack.direct && 'direct '}
          {DMG[a.attack.damageType]}
          {damage.halved && ' (Horde at half)'}
        </span>
        {canHurt && (
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              title={`${damage.dice}${hit?.critical && !dealt ? ', critical' : ''}${e.choices.damageBoost ? '. This fight adds 1d4 (or a flat 2)' : ''}`}
              aria-label={`Roll ${name}'s damage`}
              onClick={hurt}
            >
              Roll
            </button>
          </Button>
        )}
      </p>
      <output className="run-rolled">
        {[hit, dealt].map(
          (r, i) =>
            r && (
              <span key={i ? 'dealt' : 'hit'}>
                <b>{r.text}</b> <small>{r.detail}</small>
              </span>
            )
        )}
      </output>
      <div className="run-keep">
        {CONDITIONS.map(x => (
          <Button native size="sm" key={x}>
            <button
              type="button"
              className={`mini${conditions.includes(x) ? ' on' : ''}`}
              aria-pressed={conditions.includes(x)}
              aria-label={`${name}: ${x}`}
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
          </Button>
        ))}
        {counts && (
          <span className="run-tokens">
            <Button native size="sm">
              <button
                type="button"
                className="mini"
                aria-label={`One token fewer on ${name}`}
                disabled={tokens === 0}
                onClick={() => set({ tokens: tokens - 1 })}
              >
                −
              </button>
            </Button>
            <span>
              <b>{tokens}</b> {tokens === 1 ? 'token' : 'tokens'}
            </span>
            <Button native size="sm">
              <button
                type="button"
                className="mini"
                aria-label={`One more token on ${name}`}
                onClick={() => set({ tokens: tokens + 1 })}
              >
                +
              </button>
            </Button>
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
    </div>
  )

  return (
    <div
      className={`run-card${isDown(a, t) ? ' down' : ''}`}
      data-key={t.key}
      style={{ '--c': TYPE_COLOR[a.type] } as React.CSSProperties}
    >
      <AdversaryCard
        a={{ ...a, name }}
        partySize={e.partySize}
        type={typeLine(a)}
        shut={!open}
        fold={onFold}
      >
        {tracks}
      </AdversaryCard>
      {!open && tracks}
    </div>
  )
}
