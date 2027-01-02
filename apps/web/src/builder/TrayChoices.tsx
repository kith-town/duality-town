/** What a player picks before a duality roll: the trait, the Experiences, and how it is rolled. */
import type { ReactNode } from 'react'
import { cap } from '../lib/words'
import type { Trait } from './character'
import type { Advantage } from './rolls'
import { signed } from './stats'
import { Facet, Opts } from './trayParts'

type Offer = { t: Trait; value: number }

/** The trait, when the roll offers several. */
export function TraitPick({
  some,
  using,
  set
}: {
  some: Offer[]
  /** The one the roll uses. */
  using: Trait | undefined
  set: (t: Trait) => void
}) {
  if (some.length < 2) return null
  return (
    <Opts legend="Trait">
      {some.map(({ t, value }) => (
        <Facet key={t} on={using === t} onClick={() => set(t)}>
          {cap(t)} {signed(value)}
        </Facet>
      ))}
    </Opts>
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
          Add an Experience <small>a Hope each, {hope} held</small>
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
  reacts,
  feeds,
  fed,
  setFed,
  children
}: {
  advantage: Advantage
  setAdvantage: (a: Advantage) => void
  /** A Vampire with no Feed tokens: disadvantage until it feeds. */
  hungry: boolean
  reaction: boolean
  setReaction: (on: boolean) => void
  /** It can be made as a reaction: a weapon's attack never is. */
  reacts: boolean
  /** A Feed token can be spent on this roll. */
  feeds: boolean
  fed: boolean
  setFed: (on: boolean) => void
  children: ReactNode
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
      {reacts && (
        <Facet
          on={reaction}
          title="Reaction rolls work like action rolls, except they don’t generate Hope or Fear."
          onClick={() => setReaction(!reaction)}
        >
          Reaction roll
        </Facet>
      )}
      {feeds && (
        <Facet
          on={fed}
          title="Before you make an action roll, you can spend a token to make your Fear Die a d20."
          onClick={() => setFed(!fed)}
        >
          Feed token: d20 Fear Die
        </Facet>
      )}
      {children}
      {hungry && (
        <small className="hint">
          While there are no tokens on this card, you make action and reaction rolls with
          disadvantage.
        </small>
      )}
    </Opts>
  )
}
