/** What the party lends a roll: an ally's Experience, or a Tag Team Roll made with them. */
import type { Character, Derived } from './character'
import { type Ally, type Borrowed, tagTeam } from './party'
import { signed } from './stats'
import { Facet, Opts } from './trayParts'

export function PartyPicks({
  c,
  d,
  allies,
  borrowed,
  borrow,
  setBorrow,
  partner,
  setPartner,
  cost,
  reaction
}: {
  c: Character
  d: Derived
  allies: Ally[]
  borrowed: Borrowed[]
  /** The ally's Experience picked, by key. */
  borrow: string | null
  setBorrow: (key: string | null) => void
  /** The Tag Team partner's account. */
  partner: string | null
  setPartner: (account: string | null) => void
  /** Hope the roll spends so far. */
  cost: number
  reaction: boolean
}) {
  return (
    <>
      {borrowed.length > 0 && (
        <Opts
          legend={
            <>
              An ally's Experience <small>a Hope, one at a time</small>
            </>
          }
        >
          {borrowed.map(b => {
            const on = borrow === b.key
            return (
              <Facet
                key={b.key}
                on={on}
                disabled={!on && (cost >= c.play.hope || borrowed.some(x => x.key === borrow))}
                title={
                  b.via === 'Tactician'
                    ? `When ${b.ally} Helps you (their Tactician)`
                    : `${b.via}: once per rest`
                }
                onClick={() => setBorrow(on ? null : b.key)}
              >
                {b.name} {signed(b.value)} <small>{b.ally}</small>
              </Facet>
            )
          })}
        </Opts>
      )}
      {allies.length > 0 && (
        <Opts legend={<>With the party</>}>
          {allies.map(a => {
            const t = tagTeam(c, d, a)
            const on = partner === a.account
            const name = a.c.name || a.player
            return (
              <Facet
                key={a.account}
                on={on}
                disabled={!on && (!t.use || cost + t.cost > c.play.hope || !!partner || reaction)}
                title={
                  t.use
                    ? `Tag Team Roll with ${name}: ${t.cost} Hope`
                    : 'Your Tag Team Rolls this session are spent'
                }
                onClick={() => setPartner(on ? null : a.account)}
              >
                Tag Team: {name} <small>{t.cost} Hope</small>
              </Facet>
            )
          })}
        </Opts>
      )}
    </>
  )
}
