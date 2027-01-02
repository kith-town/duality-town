/** Step one of the dice tray: "What are you rolling?", everything the character can roll in one list. */
import { useId } from 'react'
import { cap } from '../lib/words'
import { type Character, type Derived, TRAITS } from './character'
import type { RollAsk } from './rollAsk'
import { traitAsk } from './rollAsks'
import { type Choice, type ChoiceGroup, rollPicks } from './rollPicks'
import { signed } from './stats'
import { useRoll } from './useRoll'

/** One line: what it is, what goes into it, and its number. */
function Row({
  name,
  note,
  value,
  off,
  onClick
}: Pick<Choice, 'name' | 'note' | 'value' | 'off'> & { onClick: () => void }) {
  return (
    <button type="button" className="roll-pick" disabled={!!off} onClick={onClick}>
      <span>
        {name}
        <small>{off ?? note}</small>
      </span>
      {value && <b className="num">{value}</b>}
    </button>
  )
}

/** A line that throws its dice at once. */
function Toss({ pick, take }: { pick: Choice; take: (choice: Choice) => void }) {
  const press = useRoll(() => {
    if (!pick.off) take(pick)
  })
  return <Row {...pick} onClick={press} />
}

export function RollPick({
  c,
  d,
  dies,
  take,
  roll,
  help,
  dice
}: {
  c: Character
  d: Derived
  /** Death moves are theirs to make. */
  dies: boolean
  /** Any line but a trait's and the last two. */
  take: (choice: Choice) => void
  roll: (ask: RollAsk) => void
  help: () => void
  dice: () => void
}) {
  const id = useId()
  const { above, below } = rollPicks(c, d, dies)
  const list = ({ name, picks }: ChoiceGroup) => (
    <section key={name} className="roll-group" aria-label={name}>
      <h3>{name}</h3>
      {picks.map(p =>
        'toss' in p ? (
          <Toss key={p.name} pick={p} take={take} />
        ) : (
          <Row key={p.name} {...p} onClick={() => take(p)} />
        )
      )}
    </section>
  )
  return (
    <div className="win-body">
      {above.map(list)}
      <section className="roll-group" aria-labelledby={id}>
        <h3 id={id}>A trait</h3>
        <div className="roll-traits">
          {TRAITS.map(t => (
            <button key={t} type="button" onClick={() => roll(traitAsk(t, d))}>
              <b className="num">{signed(d.traits[t]?.value ?? 0)}</b>
              {cap(t)}
            </button>
          ))}
        </div>
      </section>
      {below.map(list)}
      <section className="roll-group" aria-label="Anything else">
        <h3>Anything else</h3>
        <Row
          name="Help an Ally"
          note="Describe how you do so and roll an advantage die"
          value="1 Hope"
          off={c.play.hope < 1 ? 'You have no Hope left' : undefined}
          onClick={help}
        />
        <Row name="Other dice" note="Any mix of d4 to d20" onClick={dice} />
      </section>
    </div>
  )
}
