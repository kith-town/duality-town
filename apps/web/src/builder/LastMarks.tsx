/**
 * What the last mark asks of the player, under the stat rows: a full Stress track
 * turns the next Stress into a Hit Point (SRD p.50), and the last Hit Point calls
 * for a death move (p.53).
 */
import { roll } from '@randsum/roller'
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { has } from '../campaigns/rulesets'
import type { Character, Derived, Play } from './character'
import { heldFeatures, type Party } from './party'
import { type RollLog, useTableRolls } from './rollLog'
import type { Outcome } from './rolls'
import type { PlayFn } from './Sheet'
import { LOST_HP } from './selfCare'
import { useRoll } from './useRoll'

type Props = {
  c: Character
  d: Derived
  readOnly: boolean
  play: PlayFn
  keep: RollLog['keep']
  /** The campaign, whose table sees a death move's dice. */
  party: Party | null
}

export function LastMarks(props: Props) {
  const { c, d, readOnly, play } = props
  const hpMax = d.hp?.value ?? 0
  const last = hpMax > 0 && c.play.hp >= hpMax
  if (last) return <DeathMoves {...props} />
  if (readOnly || !hpMax || d.stress.value === 0 || c.play.stress < d.stress.value) return null
  return (
    <p className="notice last-mark">
      <span>Every Stress is marked. If you must mark another, mark a Hit Point instead.</span>
      <Button native size="sm">
        <button
          type="button"
          className="mini"
          onClick={() => play({ hp: c.play.hp + 1 }, 'No Stress left to mark')}
        >
          Mark a Hit Point
        </button>
      </Button>
    </p>
  )
}

function DeathMoves({ c, d, readOnly, play, keep, party }: Props) {
  const { say: tell, told } = useTableRolls(keep, c, party)
  // Kept with the marks, so Undo and a reload treat the move and what it cost as one.
  const { scars, death } = c.play
  const risked = death?.hope !== undefined && death.fear !== undefined && !death.line
  const settle = (line: string, say: string, patch: Partial<Play> = {}) =>
    play({ death: { line, final: Object.keys(patch).length > 0 }, ...patch }, say)
  const again = () => play({ death: null }, 'Ready for a new death move')

  /** Rise to the Challenge lets the Hope Die be a d20, with this few Hit Points left. */
  const hopeDie = heldFeatures(d).some(f => f.name === 'Rise to the Challenge') ? 20 : 12
  const blaze = () =>
    settle(
      'Blaze of Glory: take one final action. It critically succeeds if the GM agrees, and then you die.',
      'Blaze of Glory'
    )
  const avoid = useRoll(() => {
    if (death) return
    const die = roll(`1d${hopeDie}`).total
    const scarred = die <= d.level
    const last = scarred && d.hopeMax <= 1
    const line = `Avoid Death: Hope Die ${die}, ${scarred ? 'at or under' : 'over'} your level: ${scarred ? 'a scar' : 'no scar'}`
    settle(
      last
        ? `${line}. It crosses out your last Hope slot: your journey ends.`
        : `${line}. You are unconscious until an ally clears a Hit Point or the party finishes a long rest.`,
      'Avoid Death',
      scarred && d.hopeMax > 0 ? { scars: [...scars, ''] } : {}
    )
    tell({
      label: 'Avoid Death',
      result: scarred ? 'A scar' : 'No scar',
      detail: `Hope Die ${die}, level ${d.level}`,
      tone: scarred ? 'fear' : 'hope'
    })
  })
  const risk = useRoll(() => {
    if (death) return
    const hope = roll(`1d${hopeDie}`).total
    const fear = roll('1d12').total
    play({ death: { hope, fear } }, `Risk It All: Hope ${hope}, Fear ${fear}`)
    tell({
      label: 'Risk It All',
      result: `Hope ${hope}, Fear ${fear}`,
      detail: 'Duality Dice, before any bonus',
      tone: riskOutcome(hope, fear)
    })
  })

  return (
    <div className="notice last-hp last-mark">
      <span>
        Last Hit Point marked.{' '}
        {d.hopeMax <= 0 && 'Every Hope slot is scarred: this character’s journey ends. '}
        <a href="/rules/death/">Make a death move</a>
        {has(c.campaign?.rules, 'school.less-lethal') &&
          '. This campaign is less lethal: a move that would end the character sends them to the infirmary for a while instead.'}
      </span>
      {!readOnly && !death && (
        <span className="death-moves is-list">
          <Button native size="sm">
            <button type="button" className="mini" onClick={blaze}>
              Blaze of Glory
            </button>
          </Button>
          <span>One final action, a critical success. Then the character dies.</span>
          <Button native size="sm">
            <button type="button" className="mini" onClick={avoid}>
              Avoid Death
            </button>
          </Button>
          <span>
            Fall unconscious, and roll your Hope Die (d{hopeDie}): at {d.level} or under, gain a
            scar.
          </span>
          <Button native size="sm">
            <button type="button" className="mini" onClick={risk}>
              Risk It All
            </button>
          </Button>
          <span>
            Roll your Duality Dice (Hope d{hopeDie}, Fear d12). Hope clears marks; Fear is death.
          </span>
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              disabled={d.hopeMax <= 0}
              onClick={() => play({ scars: [...scars, ''] }, 'Gained a scar')}
            >
              Gain a scar
            </button>
          </Button>
          <span>Cross out a Hope slot for good, when your GM or a feature says so.</span>
        </span>
      )}
      {told}
      {death?.line && (
        <span className="death-came" role="status">
          {death.line}{' '}
          {!readOnly && (
            <Again onClick={again} label={death.final ? 'New death move' : undefined} />
          )}
        </span>
      )}
      {!readOnly && risked && (
        <Risked
          c={c}
          d={d}
          play={play}
          hope={death.hope ?? 0}
          fear={death.fear ?? 0}
          again={again}
        />
      )}
    </div>
  )
}

const Again = ({ onClick, label }: { onClick: () => void; label?: string | undefined }) => (
  <Button native size="sm">
    <button type="button" className="mini" onClick={onClick}>
      {label ?? 'Choose again'}
    </button>
  </Button>
)

/**
 * Risk It All's result. Dice that match as rolled clear everything whatever the
 * bonus; a bonus that draws level with Fear counts as a match too.
 */
export const riskOutcome = (die: number, fear: number, bonus = 0): Outcome =>
  die === fear || die + bonus === fear ? 'critical' : die + bonus > fear ? 'hope' : 'fear'

/** Risk It All rolled: bonuses to the Hope Die, then what it clears. */
function Risked({
  c,
  d,
  play,
  hope: die,
  fear,
  again
}: Pick<Props, 'c' | 'd' | 'play'> & {
  hope: number
  fear: number
  again: () => void
}) {
  const { stress } = c.play
  const [bonus, setBonus] = useState(0)
  const [forHp, setForHp] = useState<number | null>(null)
  /** Reanimated: a failure turned into a success for a Hit Point slot (SRD p.45). */
  const [stays, setStays] = useState(false)
  // Marking the last slot for good is death: it takes one more to stay.
  const canStay = (d.hp?.value ?? 0) > 1 && heldFeatures(d).some(f => f.name === 'Won’t Stay Dead')
  const hope = die + bonus
  const outcome = riskOutcome(die, fear, bonus)
  const paid = outcome === 'fear' && canStay && stays
  const lives = outcome !== 'fear' || paid
  const hp = c.play.hp - (paid ? 1 : 0)
  const lost = c.play.counters ?? {}
  const toHp = Math.min(hp, hope, forHp ?? hope)
  const toStress = Math.min(stress, hope - toHp)
  const clear = () => {
    play(
      outcome === 'critical'
        ? { hp: 0, stress: 0 }
        : {
            // The whole die can go to Stress: the move is still made.
            death: { line: 'Risk It All: you stay on your feet.', final: true },
            hp: hp - toHp,
            stress: stress - toStress,
            ...(paid ? { counters: { ...lost, [LOST_HP]: (lost[LOST_HP] ?? 0) + 1 } } : {})
          },
      'Risk It All'
    )
  }
  return (
    <span className="death-came" role="status">
      Risk It All: Hope {hope}, Fear {fear}.{' '}
      {outcome === 'critical'
        ? 'The dice match: you stay up and clear everything.'
        : lives
          ? `You stay on your feet. Divide ${hope} between your marks.`
          : 'The Fear Die is higher: you die.'}
      <span className="death-moves">
        <DeathNumber label="Hope Die bonus" value={bonus} max={20} set={setBonus} />
        {outcome === 'fear' && canStay && (
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              aria-pressed={stays}
              title="Permanently mark a Hit Point to succeed instead"
              onClick={() => setStays(!stays)}
            >
              Won’t Stay Dead
            </button>
          </Button>
        )}
        {lives && outcome !== 'critical' && (
          <>
            <DeathNumber label="Hit Points" value={toHp} max={Math.min(hp, hope)} set={setForHp} />
            <span>and {toStress} Stress</span>
          </>
        )}
        {lives && (
          <Button native size="sm">
            <button type="button" className="mini" onClick={clear}>
              Clear them
            </button>
          </Button>
        )}
        <Again onClick={again} />
      </span>
    </span>
  )
}

function DeathNumber({
  label,
  value,
  max,
  set
}: {
  label: string
  value: number
  max: number
  set: (n: number) => void
}) {
  return (
    <label>
      {label}{' '}
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        value={value}
        onChange={e => set(Math.max(0, Math.min(max, Math.trunc(Number(e.target.value)) || 0)))}
      />
    </label>
  )
}
