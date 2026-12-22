/** What a player picks before a duality roll: the trait, the Experiences, and how it is rolled. */
import type { Trait } from './character'
import { cap } from './marks'
import type { Advantage } from './rolls'
import { signed } from './stats'
import { Facet, Opts } from './trayParts'

type Offer = { t: Trait; value: number }

export function TraitPick({
  any,
  some,
  using,
  trait,
  set
}: {
  /** Every trait, for a roll opened from no trait or weapon. */
  any: Offer[]
  /** The few an ask offers. */
  some: Offer[]
  /** The one the roll uses. */
  using: Trait | undefined
  /** The one the player picked. */
  trait: Trait | null
  set: (t: Trait | null) => void
}) {
  return (
    <>
      {any.length > 0 && (
        <Opts
          legend={
            <>
              Trait <small>the one your GM asks for</small>
            </>
          }
        >
          {any.map(({ t, value }) => (
            <Facet key={t} on={trait === t} onClick={() => set(t)}>
              {cap(t)} {signed(value)}
            </Facet>
          ))}
          <Facet on={trait === null} onClick={() => set(null)}>
            No trait
          </Facet>
        </Opts>
      )}
      {some.length > 1 && (
        <Opts legend={<>Trait</>}>
          {some.map(({ t, value }) => (
            <Facet key={t} on={using === t} onClick={() => set(t)}>
              {cap(t)} {signed(value)}
            </Facet>
          ))}
        </Opts>
      )}
    </>
  )
}

export function ExperiencePicks({
  offered,
  picked,
  set,
  hope,
  full
}: {
  offered: { index: number; name: string; value: number }[]
  picked: number[]
  set: (picked: number[]) => void
  hope: number
  /** No Hope is left for another. */
  full: boolean
}) {
  if (!offered.length) return null
  return (
    <Opts
      legend={
        <>
          Experiences <small>a Hope each, {hope} held</small>
        </>
      }
    >
      {offered.map(e => {
        const on = picked.includes(e.index)
        return (
          <Facet
            key={e.index}
            on={on}
            disabled={!on && full}
            onClick={() => set(on ? picked.filter(i => i !== e.index) : [...picked, e.index])}
          >
            {e.name} {signed(e.value)}
          </Facet>
        )
      })}
    </Opts>
  )
}

export function RollWith({
  advantage,
  setAdvantage,
  hungry,
  reaction,
  setReaction,
  feeds,
  fed,
  setFed
}: {
  advantage: Advantage
  setAdvantage: (a: Advantage) => void
  /** A Vampire with no Feed tokens: disadvantage until it feeds. */
  hungry: boolean
  reaction: boolean
  setReaction: (on: boolean) => void
  /** A Feed token can be spent on this roll. */
  feeds: boolean
  fed: boolean
  setFed: (on: boolean) => void
}) {
  return (
    <Opts legend={<>Roll with</>}>
      {(['advantage', 'disadvantage'] as const).map(a => (
        <Facet
          key={a}
          on={advantage === a || (hungry && a === 'disadvantage')}
          disabled={hungry && a === 'disadvantage'}
          onClick={() => setAdvantage(advantage === a ? null : a)}
        >
          {a === 'advantage' ? 'Advantage' : 'Disadvantage'}
        </Facet>
      ))}
      <Facet
        on={reaction}
        title="A reaction roll gains no Hope and gives the GM no Fear"
        onClick={() => setReaction(!reaction)}
      >
        Reaction roll
      </Facet>
      {feeds && (
        <Facet
          on={fed}
          title="Spend a Feed token before an action roll: your Fear Die is a d20"
          onClick={() => setFed(!fed)}
        >
          Feed token: d20 Fear Die
        </Facet>
      )}
      {hungry && (
        <small className="hint">No Feed tokens: disadvantage, which an advantage cancels.</small>
      )}
    </Opts>
  )
}
