/**
 * What a class counts for itself, on the sheet's dark half: Favor, Focus, Slayer Dice, the
 * Unstoppable Die, the Prayer Dice. Here only: the feature it belongs to, on the Features page,
 * has the rules and what it is spent on, and the name here opens them in a note.
 */

import { pressable } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import { counterFor } from './abilities'
import { circleOf, entitiesElse } from './circles'
import { prayerCount } from './classPools'
import { Vital } from './DarkHalf'
import type { Desk } from './desk'
import { Mini } from './Mini'
import { Md } from './marks'
import { Note } from './Note'
import { heldFeatures } from './party'

const COUNTED = [
  'Unstoppable',
  'Slayer',
  'Stance Fighter',
  'Favor',
  'Strange Patterns',
  'Prayer Dice',
  'Hallowed Hope'
]

/** Whether a feature's count is marked here, so its own block leaves it out. */
export const countedHere = (feature: string) =>
  COUNTED.includes(feature) || circleOf(feature) !== null

/** The Prayer Dice as they fell (SRD p.24): each spent on a roll or against damage, or for Hope. */
function PrayerDice({ desk: { c, d, play } }: { desk: Desk }) {
  const dice = c.play.prayer ?? []
  const spend = (at: number, forHope: boolean) => {
    const value = dice[at] ?? 0
    play(
      {
        prayer: dice.filter((_, i) => i !== at),
        ...(forHope ? { hope: Math.min(d.hopeMax, c.play.hope + value) } : {})
      },
      `Spent a Prayer Die: ${value}`
    )
  }
  if (!c.play.prayer) return <p className="says">Not rolled yet this session</p>
  if (!dice.length)
    return (prayerCount(d) ?? 0) > 0 ? (
      <p className="says">All spent until the next session</p>
    ) : null
  return (
    <div className="prayer">
      {dice.map((v, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: dice have no name but their place
        <span className="prayer-die" key={i}>
          <b>{v}</b>
          <Mini
            label={`Spend the ${v} on a roll or against damage`}
            title={
              'You can use a spent die’s value to reduce incoming damage, add to a roll’s result after the roll is made, or gain Hope equal to the result.'
            }
            onClick={() => spend(i, false)}
          >
            Spend
          </Mini>
          <Mini
            label={`Spend the ${v} for Hope`}
            title={`Gain ${v} Hope`}
            disabled={c.play.hope >= d.hopeMax}
            onClick={() => spend(i, true)}
          >
            Hope
          </Mini>
        </span>
      ))}
    </div>
  )
}

/** A number chosen after a rest (Strange Patterns), rather than spent. */
function Chosen({
  name,
  value,
  max,
  set
}: {
  name: string
  value: number
  max: number
  set: (n: number) => void
}) {
  const step = (n: number, does: string) => (
    <Button native>
      <button
        type="button"
        aria-label={`${name}: one ${does}`}
        {...pressable(value + n < 1 || value + n > max, () => set(value + n))}
      >
        {n < 0 ? '−' : '+'}
      </button>
    </Button>
  )
  return (
    <span className="stepper">
      {step(-1, 'fewer')}
      <span className="stepper-val">
        <b>{value}</b>
      </span>
      {step(1, 'more')}
    </span>
  )
}

export function ClassResource({ desk }: { desk: Desk }) {
  const { d, deal } = desk
  const held = heldFeatures(d)
  return held
    .filter(f => countedHere(f.name))
    .map(f => {
      const text = <Md text={f.text} />
      const counter = counterFor(f, deal.x)
      const value = counter ? (deal.counters[f.owner] ?? counter.start) : 0
      // Every circle together holds as many Entities as the level.
      const room = circleOf(f.name) ? d.level - entitiesElse(held, deal.counters, f.owner) : null
      const max = Math.min(counter?.max ?? 0, room ?? Number.POSITIVE_INFINITY)
      if (counter?.max && counter.min === 0)
        return (
          <Vital
            key={f.owner}
            kind="dot"
            name={counter.label}
            value={Math.min(max, value)}
            max={Math.max(0, max)}
            none="No room: your other circles are full"
            text={text}
            onChange={n => deal.setCounter(f.owner, n)}
          />
        )
      return (
        <div key={f.owner} className="vital vital-chosen">
          <div className="vital-name">
            <Note as="h2" title={f.name} text={text}>
              {f.name}
            </Note>
          </div>
          {counter ? (
            <Chosen
              name={f.name}
              value={value}
              max={counter.max ?? 12}
              set={n => deal.setCounter(f.owner, n)}
            />
          ) : (
            <PrayerDice desk={desk} />
          )}
        </div>
      )
    })
}
