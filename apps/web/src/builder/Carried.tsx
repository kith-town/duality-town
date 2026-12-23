/** The Inventory Weapons: up to two carried beside the active ones, and the way into a hand (SRD p.55). */
import { useState } from 'react'
import { type Character, type Derived, derive } from './character'
import { WEAPONS } from './data'
import type { Desk } from './desk'
import {
  armorAfter,
  barehanded,
  type Hands,
  handsFull,
  handsOf,
  MAX_CARRIED,
  setPrimary,
  swapIn
} from './hands'
import { gearPath, ownWeapons, weaponOf } from './homebrew'
import { cap, Md } from './marks'
import { Note } from './Note'
import { weaponTraits } from './rollAsks'
import { signed } from './stats'

/** On a Brawler's primary: the way back to Brawler's Strike, with the weapon kept. */
export function PutAway({ desk: { c, play } }: { desk: Desk }) {
  const next = barehanded(c)
  return 'why' in next ? (
    <span className="says">{next.why}</span>
  ) : (
    <button
      type="button"
      className="lnk"
      title="Fight with Brawler’s Strike"
      onClick={() => play(armorAfter(c, next), 'Weapons put away', next)}
    >
      Put away
    </button>
  )
}

/** A carried weapon with the sheet it would be used with: its numbers are those it has in hand. */
export function inHand(c: Character, slug: string): { w: Derived['primary']; d: Derived } {
  const off = weaponOf(c, slug)?.slot === 'secondary'
  // Beside what stays in hand, whose features can change it.
  const d = derive(
    off
      ? { ...c, primary: handsFull(c) ? null : c.primary, secondary: slug }
      : setPrimary({ ...c, secondary: handsFull(c) ? null : c.secondary }, slug)
  )
  return { w: off ? d.secondary : d.primary, d }
}

const TIERS = [1, 2, 3, 4].map(tier => ({
  label: `Tier ${tier}`,
  weapons: WEAPONS.filter(w => w.tier === tier).sort((a, b) => a.name.localeCompare(b.name))
}))

/** What a carried weapon would do in hand, in a line. */
function inShort({ w, d }: ReturnType<typeof inHand>): string {
  if (!w) return ''
  const traits = weaponTraits(w, d).map(t => `${cap(t)} ${signed(d.traits[t]?.value ?? 0)}`)
  const [only] = traits
  const how = traits.length === 1 && only ? only : 'a trait of your choice'
  return `${w.range}, ${how}, ${w.damage} ${w.type}.${
    w.feature ? ` ${w.feature.name}: ${w.feature.text}` : ''
  }`
}

export function CarriedWeapons({ desk: { c, d, play, readOnly } }: { desk: Desk }) {
  /** The carried weapon being equipped, by its place: it asks whether that is at a rest or now. */
  const [asking, setAsking] = useState<number | null>(null)
  const hands = handsOf(c)
  const carried = hands.carried ?? []
  const equip = (next: Hands, name: string, stress = 0) => {
    play(
      { ...armorAfter(c, next), ...(stress ? { stress: c.play.stress + stress } : {}) },
      `Equipped ${name}`,
      next
    )
    setAsking(null)
  }
  const drop = (i: number, name: string) => {
    play({}, `Put down ${name}`, { ...hands, carried: carried.filter((_, j) => j !== i) })
    setAsking(null)
  }
  const own = ownWeapons(c)
  const stressed = c.play.stress >= d.stress.value
  if (!carried.length && readOnly) return null
  return (
    <section className="carried" aria-label="Weapons carried">
      <ul className="wear">
        {carried.map((slug, i) => {
          const held = inHand(c, slug)
          const swap = swapIn(c, i)
          const name = held.w?.name ?? slug
          return (
            <li key={`${slug}-${i}`}>
              <span className="wear-what">
                <small>Carried</small>
                {held.w ? (
                  <Note
                    title={name}
                    text={<Md text={inShort(held)} />}
                    page={held.w.page}
                    href={gearPath('weapons', held.w.slug)}
                  >
                    {name}
                  </Note>
                ) : (
                  `${slug}, not a weapon this character has`
                )}
                <span className="print-only">{inShort(held)}</span>
              </span>
              {!readOnly && (
                <button
                  type="button"
                  className="lnk"
                  aria-expanded={asking === i}
                  aria-label={`Equip ${name}…`}
                  onClick={() => setAsking(asking === i ? null : i)}
                >
                  Equip
                </button>
              )}
              {asking === i && (
                <span className="wear-ask">
                  {'why' in swap ? (
                    <span className="says">{swap.why}</span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="mini"
                        aria-label={`Equip at rest: ${name}`}
                        title="Free during a rest or a moment of calm"
                        onClick={() => equip(swap, name)}
                      >
                        Equip at rest
                      </button>
                      <button
                        type="button"
                        className="mini"
                        disabled={stressed}
                        aria-label={`Now: mark a Stress, equip ${name}`}
                        onClick={() => equip(swap, name, 1)}
                      >
                        Now: mark a Stress
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="lnk"
                    aria-label={`Stop carrying ${name}`}
                    onClick={() => drop(i, name)}
                  >
                    Stop carrying
                  </button>
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {carried.length < MAX_CARRIED && !readOnly && (
        <select
          className="swap-out"
          aria-label="Carry another weapon"
          value=""
          onChange={e => {
            const w = weaponOf(c, e.target.value)
            if (w) play({}, `Carrying ${w.name}`, { ...hands, carried: [...carried, w.slug] })
          }}
        >
          <option value="">Carry another weapon…</option>
          {[...(own.length ? [{ label: 'Homebrew', weapons: own }] : []), ...TIERS].map(
            ({ label, weapons }) => (
              <optgroup key={label} label={label}>
                {weapons.map(w => (
                  <option key={w.slug} value={w.slug}>
                    {w.name}
                    {w.slot === 'secondary' ? ' (secondary)' : ''}
                  </option>
                ))}
              </optgroup>
            )
          )}
        </select>
      )}
    </section>
  )
}
