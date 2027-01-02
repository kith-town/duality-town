/**
 * What the last mark asks of the player, under the stat rows: a full Stress track
 * turns the next Stress into a Hit Point (SRD p.50), and the last Hit Point calls
 * for a death move (p.53), made in a window of its own.
 */
import { roll } from '@randsum/roller'
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useRef, useState } from 'react'
import { has } from '../campaigns/rulesets'
import type { Character, Derived, Play } from './character'
import { conditionsOf } from './classPools'
import { heldFeatures, type Party } from './party'
import { type RollLog, useTableRolls } from './rollLog'
import type { Outcome } from './rolls'
import type { PlayFn } from './Sheet'
import { LOST_HP } from './selfCare'
import { useRoll } from './useRoll'
import { Window } from './Window'

type Props = {
  c: Character
  d: Derived
  play: PlayFn
}

/** Under the marks. `dying`: the window with the death moves is open, and says the rest. */
export function LastMarks({
  c,
  d,
  readOnly,
  play,
  dying,
  die
}: Props & { readOnly: boolean; dying: boolean; die: () => void }) {
  const hpMax = d.hp?.value ?? 0
  const { death } = c.play
  if (hpMax > 0 && c.play.hp >= hpMax)
    return (
      <div className="notice last-hp last-mark">
        <span>
          Last Hit Point marked.{' '}
          {d.hopeMax <= 0 && 'Every Hope slot is scarred. This character’s journey ends. '}
          {!dying && death?.line && <span className="death-came">{death.line}</span>}
        </span>
        {!readOnly &&
          !dying &&
          (death?.line ? (
            <Again
              label={death.final ? 'New death move' : undefined}
              onClick={() => {
                play({ death: null }, AGAIN)
                die()
              }}
            />
          ) : (
            <Button native size="sm">
              <button type="button" className="go" onClick={die}>
                {death ? 'Finish your death move' : 'Make a death move'}
              </button>
            </Button>
          ))}
      </div>
    )
  if (readOnly || !hpMax || d.stress.value === 0 || c.play.stress < d.stress.value) return null
  return (
    <p className="notice last-mark">
      <span>
        Every Stress is marked
        {conditionsOf(c, d).includes('Vulnerable') && ', so you are Vulnerable until you clear one'}
        . If you must mark another, mark a Hit Point instead.
      </span>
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

/** Each death move in the SRD's words ("Death"), its opening and what its roll does. */
export const DEATH_MOVES = {
  'Blaze of Glory':
    'Take one final action. It automatically critically succeeds (with GM approval), and then you cross through the veil of death.',
  'Avoid Death':
    'Your character avoids death and faces the consequences. After your character falls unconscious, roll your Hope Die. If its value is equal to or less than your character’s level, they gain a scar.',
  'Risk It All':
    'Roll your Duality Dice. If the Hope Die is higher, your character stays on their feet and clears a number of Hit Points or Stress equal to the value of the Hope Die. If the Fear Die is higher, your character crosses through the veil of death. If the Duality Dice show matching results, your character stays up and clears all Hit Points and Stress.'
}

const AGAIN = 'Ready for a new death move'

/** The three death moves in a window, and what the one taken came to. */
export function DeathMove({
  c,
  d,
  play,
  keep,
  party,
  close
}: Props & {
  keep: RollLog['keep']
  /** The campaign, whose table sees a death move's dice. */
  party: Party | null
  close: () => void
}) {
  const { say: tell, told } = useTableRolls(keep, c, party)
  // Kept with the marks, so Undo and a reload treat the move and what it cost as one.
  const { scars, death } = c.play
  const risked = death?.hope !== undefined && death.fear !== undefined && !death.line
  const settle = (line: string, say: string, patch: Partial<Play> = {}) =>
    play({ death: { line, final: Object.keys(patch).length > 0 }, ...patch }, say)
  const again = () => play({ death: null }, AGAIN)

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

  const moves: readonly (readonly [string, string, () => void])[] = [
    ['Blaze of Glory', DEATH_MOVES['Blaze of Glory'], blaze],
    ['Avoid Death', DEATH_MOVES['Avoid Death'], avoid],
    ['Risk It All', DEATH_MOVES['Risk It All'], risk]
  ]
  const body = useRef<HTMLDivElement>(null)
  // The button pressed is gone: the keyboard goes on from what came of it.
  const step = death ? (risked ? 'risk' : 'done') : 'moves'
  const was = useRef(step)
  useEffect(() => {
    if (was.current === step) return
    was.current = step
    body.current?.focus()
  }, [step])

  return (
    <Window
      title="Death move"
      close={close}
      foot={
        <Button native>
          <button
            type="button"
            className={death?.line ? 'btn' : 'btn ghost'}
            data-calls-off={death?.line ? undefined : ''}
            onClick={close}
          >
            {death?.line ? 'Done' : 'Not yet'}
          </button>
        </Button>
      }
    >
      <div className="death" ref={body} tabIndex={-1}>
        {!death && (
          <>
            <p className="says">
              Your last Hit Point is marked. <a href="/rules/death/">How death works</a>
            </p>
            {has(c.campaign?.rules, 'school.less-lethal') && (
              <p className="says">
                In a less lethal campaign, any death move that would normally lead to a character’s
                demise instead puts them in the infirmary for a few weeks or sends them home for an
                extended period of time.
              </p>
            )}
            <ul className="death-moves">
              {moves.map(([name, does, take]) => (
                <li key={name}>
                  <div>
                    <b id={`move-${slugOf(name)}`}>{name}</b>
                    <p>{does}</p>
                  </div>
                  <Button native>
                    <button
                      type="button"
                      className="btn"
                      aria-describedby={`move-${slugOf(name)}`}
                      onClick={take}
                    >
                      {name === 'Blaze of Glory' ? 'Choose' : 'Roll'}
                    </button>
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
        {death?.line && (
          <p className="death-came">
            {death.line}{' '}
            <Again onClick={again} label={death.final ? 'New death move' : undefined} />
          </p>
        )}
        {risked && (
          <Risked {...{ c, d, play, again }} hope={death.hope ?? 0} fear={death.fear ?? 0} />
        )}
        {told}
      </div>
    </Window>
  )
}

const slugOf = (name: string) => name.toLowerCase().replace(/ /g, '-')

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
    <div className="death-came">
      <b>
        Risk It All: Hope {hope}, Fear {fear}.
      </b>{' '}
      {outcome === 'critical'
        ? 'The dice match: you stay up and clear everything.'
        : lives
          ? `You stay on your feet. Divide ${hope} between your marks.`
          : 'The Fear Die is higher: you die.'}
      <div className="death-split">
        <DeathNumber label="Hope Die bonus" value={bonus} max={20} set={setBonus} />
        {outcome === 'fear' && canStay && (
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              aria-pressed={stays}
              title="You can permanently mark a Hit Point to succeed instead."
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
      </div>
    </div>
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
