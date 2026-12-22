/** The active weapons, for the sheet's top, and the gear column: armor, the companion and the inventory. */
import { type ReactNode, useState } from 'react'
import { BeastSlot } from './Beast'
import { CarriedWeapons, PutAway } from './Carried'
import { CompanionCard } from './Companion'
import type { Desk } from './desk'
import { ArmorSlot, WeaponSlot } from './Gear'
import { handsFull } from './hands'
import { Inventory } from './Inventory'
import { Calc } from './marks'
import { href } from './store'

export function GearColumn({ desk, children }: { desk: Desk; children: ReactNode }) {
  return (
    <div className="scol scol-gear">
      <fieldset className="ro-lock" disabled={desk.readOnly}>
        {children}
      </fieldset>
    </div>
  )
}

/** In the order a fight asks for it: potions, carried weapons, the companion; then the rest. */
export function GearPane({ desk }: { desk: Desk }) {
  const { c, d, play, roll, deal, short, open } = desk
  const { uses, folded, fold } = deal
  const [editing, setEditing] = useState<number | null>(null)
  const bag = { desk, editing, setEditing }
  return (
    <section className="scol pane" id="pane-gear" data-pane="gear" aria-label="Gear">
      <Inventory {...bag} potions />
      <div className="slots">
        <CarriedWeapons desk={desk} />
      </div>
      {d.hasCompanion && (
        <CompanionCard
          c={c}
          d={d}
          play={play}
          roll={roll}
          uses={uses}
          shut={folded('companion')}
          fold={() => fold('companion')}
        />
      )}
      <div className="slots">
        <ArmorSlot
          d={d}
          shut={short('armor')}
          fold={() => open('armor')}
          change={href.build(c.id, 'armor')}
        />
      </div>
      <Inventory {...bag} />
    </section>
  )
}

/** The active weapons and Proficiency: a box in the sheet's top, by Hit Points and Hope. */
export function WeaponsBox({ desk }: { desk: Desk }) {
  const { c, d, play, roll, deal, short, open } = desk
  const { uses } = deal
  const held = [d.primary?.name, d.secondary?.name].filter(Boolean)
  const achievements = [2, 5, 8].filter(l => l <= d.level).length
  const profLines = [
    '1 at level 1',
    ...(achievements ? [`+${achievements} tier achievements`] : []),
    ...(d.proficiency - 1 - achievements
      ? [`+${d.proficiency - 1 - achievements} advancements`]
      : [])
  ]
  return (
    <div className="grp grp-weapons">
      <h2 className="grp-label">Active Weapons</h2>
      <span className="prof">
        Proficiency{' '}
        <Calc className="prof-dots" total={d.proficiency} lines={profLines}>
          {Array.from({ length: 6 }, (_, i) => (
            <i key={i} className={i < d.proficiency ? 'on' : undefined} />
          ))}
          <span className="sr-only">{d.proficiency}</span>
        </Calc>
      </span>
      <div className="slots">
        {d.canBeast && (
          <BeastSlot
            c={c}
            d={d}
            play={play}
            roll={roll}
            uses={uses}
            shut={short('beast')}
            fold={() => open('beast')}
          />
        )}
        {d.beast && held.length > 0 && (
          <p className="beast-note">{held.join(' and ')} can’t be used in this form.</p>
        )}
        {/* Put away in a Beastform: on paper they are still what the character owns. */}
        <div className={d.beast ? 'in-hand print-only' : 'in-hand'}>
          <WeaponSlot
            slot="Primary"
            w={d.primary}
            d={d}
            shut={short('primary')}
            fold={() => open('primary')}
            change={href.build(c.id, 'primary')}
            foot={
              d.cls?.slug === 'brawler' && d.primary?.slug ? <PutAway desk={desk} /> : undefined
            }
            roll={roll}
          />
          <WeaponSlot
            slot="Secondary"
            w={d.secondary}
            d={d}
            shut={short('secondary')}
            fold={() => open('secondary')}
            change={href.build(c.id, 'secondary')}
            roll={roll}
            empty={handsFull(c) && d.primary ? `${d.primary.name} takes both hands` : undefined}
          />
        </div>
      </div>
    </div>
  )
}
