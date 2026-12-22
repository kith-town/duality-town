/** The gear column: weapons, armor, the companion, the inventory and gold. */
import { has } from '../campaigns/rulesets'
import { BeastSlot } from './Beast'
import { CarriedWeapons, PutAway } from './Carried'
import { CompanionCard } from './Companion'
import type { Desk } from './desk'
import { ArmorSlot, Inventory, WeaponSlot } from './Gear'
import { handsFull } from './hands'
import { Calc, Track } from './marks'
import { ECard } from './SheetCards'
import { href } from './store'

const GOLD = [
  ['handfuls', 'Handfuls', 9, 'handful'],
  ['bags', 'Bags', 9, 'bag'],
  ['chest', 'Chest', 1, 'chest']
] as const

export function GearColumn({ desk }: { desk: Desk }) {
  const { c, d, readOnly, play, roll, deal, short, open } = desk
  const { uses, folded, fold } = deal
  const achievements = [2, 5, 8].filter(l => l <= d.level).length
  const profLines = [
    '1 at level 1',
    ...(achievements ? [`+${achievements} tier achievements`] : []),
    ...(d.proficiency - 1 - achievements
      ? [`+${d.proficiency - 1 - achievements} advancements`]
      : [])
  ]
  return (
    <div className="scol scol-gear">
      <fieldset className="ro-lock" disabled={readOnly}>
        <section
          className="scol pane"
          id="pane-gear"
          data-pane="gear"
          aria-label="Weapons, armor and inventory"
        >
          <h2 className="pane-head sheet-banner">
            Active Weapons
            <span className="stat-label prof">
              Proficiency{' '}
              <Calc className="prof-dots" total={d.proficiency} lines={profLines}>
                {Array.from({ length: 6 }, (_, i) => (
                  <i key={i} className={i < d.proficiency ? 'on' : undefined} />
                ))}
                <span className="sr-only">{d.proficiency}</span>
              </Calc>
            </span>
          </h2>
          <div className="slots">
            {d.canBeast && (
              <BeastSlot
                c={c}
                d={d}
                play={play}
                roll={roll}
                uses={uses}
                shut={folded('beast')}
                fold={() => fold('beast')}
              />
            )}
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
              roll={d.beast ? undefined : roll}
            />
            <WeaponSlot
              slot="Secondary"
              w={d.secondary}
              d={d}
              shut={short('secondary')}
              fold={() => open('secondary')}
              change={href.build(c.id, 'secondary')}
              roll={d.beast ? undefined : roll}
              empty={handsFull(c) && d.primary ? `${d.primary.name} takes both hands` : undefined}
            />
            <ArmorSlot
              d={d}
              shut={short('armor')}
              fold={() => open('armor')}
              change={href.build(c.id, 'armor')}
            />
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
          <Inventory c={c} d={d} play={play} />
          {/* Tech-based campaigns trade in Credits instead (SRD p.196). */}
          {!has(c.campaign?.rules, 'tech.credits') && (
            <ECard kind="gear" type="Gold">
              <div className="gold">
                {GOLD.map(([key, label, max, kind]) => (
                  <div key={key} className="gold-row">
                    <span className="stat-label">
                      {label} <b>{c.play.gold[key]}</b>
                    </span>
                    <Track
                      kind={kind}
                      label={label}
                      value={c.play.gold[key]}
                      max={max}
                      onChange={n => play({ gold: { ...c.play.gold, [key]: n } })}
                    />
                  </div>
                ))}
              </div>
            </ECard>
          )}
        </section>
      </fieldset>
    </div>
  )
}
