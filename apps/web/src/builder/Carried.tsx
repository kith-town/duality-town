/** The Inventory Weapons: up to two carried beside the active ones, and the way into a hand (SRD p.55). */
import { Button } from 'kithtown/ui/react/button'
import { type Character, type Derived, derive } from './character'
import { WEAPONS } from './data'
import type { Desk } from './desk'
import { EquipSlot, WeaponSlot } from './Gear'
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
import { ownWeapons, weaponOf } from './homebrew'

/** On a Brawler's primary: the way back to Brawler's Strike, with the weapon kept. */
export function PutAway({ desk: { c, play } }: { desk: Desk }) {
  const next = barehanded(c)
  return 'why' in next ? (
    <span className="hint">{next.why}</span>
  ) : (
    <Button native size="sm">
      <button
        type="button"
        className="mini"
        title="Fight with Brawler’s Strike"
        onClick={() => play(armorAfter(c, next), 'Weapons put away', next)}
      >
        Put away
      </button>
    </Button>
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

export function CarriedWeapons({ desk: { c, d, play, short, open, readOnly } }: { desk: Desk }) {
  const hands = handsOf(c)
  const carried = hands.carried ?? []
  /** After a swap the cards are short again: a second press can't land on the weapon put away. */
  const equip = (next: Hands, name: string, stress = 0) =>
    play(
      {
        ...armorAfter(c, next),
        ...(stress ? { stress: c.play.stress + stress } : {}),
        collapsed: c.play.collapsed.filter(k => !k.startsWith('open:carried:'))
      },
      `Equipped ${name}`,
      next
    )
  const own = ownWeapons(c)
  const stressed = c.play.stress >= d.stress.value
  return (
    <section className="slots carried" aria-label="Weapons carried">
      {(carried.length > 0 || !readOnly) && (
        <h3 className="stat-label">
          Weapons carried{' '}
          <b>
            {carried.length}/{MAX_CARRIED}
          </b>
        </h3>
      )}
      {carried.map((slug, i) => {
        const held = inHand(c, slug)
        const swap = swapIn(c, i)
        const name = held.w?.name ?? slug
        const key = `carried:${slug}`
        const drop = (
          <Button native size="sm">
            <button
              type="button"
              className="x"
              aria-label={`Stop carrying ${name}`}
              onClick={() =>
                play({}, `Put down ${name}`, {
                  ...hands,
                  carried: carried.filter((_, j) => j !== i)
                })
              }
            >
              ×
            </button>
          </Button>
        )
        if (!held.w)
          return (
            <EquipSlot
              key={`${slug}-${i}`}
              slot="Carried"
              bare
              empty={
                <>
                  Not a weapon this character has: {slug} {drop}
                </>
              }
            />
          )
        return (
          <WeaponSlot
            key={`${slug}-${i}`}
            slot="Carried"
            bare
            w={held.w}
            d={held.d}
            shut={short(key)}
            fold={() => open(key)}
            action={
              short(key) && (
                <Button native size="sm">
                  <button
                    type="button"
                    className="mini pcard-roll"
                    aria-label={`Equip ${name}…`}
                    onClick={() => open(key)}
                  >
                    Equip
                  </button>
                </Button>
              )
            }
            foot={
              <>
                {'why' in swap ? (
                  <span className="hint">{swap.why}</span>
                ) : (
                  <>
                    <Button native size="sm">
                      <button
                        type="button"
                        className="mini"
                        aria-label={`Equip at rest: ${name}`}
                        title="Free during a rest or a moment of calm"
                        onClick={() => equip(swap, name)}
                      >
                        Equip at rest
                      </button>
                    </Button>
                    <Button native size="sm">
                      <button
                        type="button"
                        className="mini"
                        disabled={stressed}
                        aria-label={`Now: mark a Stress, equip ${name}`}
                        onClick={() => equip(swap, name, 1)}
                      >
                        Now: mark a Stress
                      </button>
                    </Button>
                  </>
                )}
                {drop}
              </>
            }
          />
        )
      })}
      {carried.length < MAX_CARRIED && (
        <EquipSlot
          slot="Carried"
          bare
          empty={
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
          }
        />
      )}
    </section>
  )
}
