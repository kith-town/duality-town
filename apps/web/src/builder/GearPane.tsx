/** The Gear page: what is worn and in hand, the weapons carried, the gold, and the bag. */
import { has } from '../campaigns/rulesets'
import { ArmorName } from './ArmorName'
import { CarriedWeapons, PutAway } from './Carried'
import type { Desk } from './desk'
import { handsFull } from './hands'
import { Inventory } from './Inventory'
import { Track } from './marks'
import { href } from './store'

const GOLD = [
  ['handfuls', 'Handfuls', 9, 'handful'],
  ['bags', 'Bags', 9, 'bag'],
  ['chest', 'Chest', 1, 'chest']
] as const

export function GearPane({ desk }: { desk: Desk }) {
  return (
    <fieldset className="ro-lock pane-body two" disabled={desk.readOnly}>
      <section aria-label="Wearing and wielding">
        <h2>Wearing and wielding</h2>
        <Worn desk={desk} />
        <CarriedWeapons desk={desk} />
        <Gold desk={desk} />
      </section>
      <section aria-label="Carrying">
        <h2>Carrying</h2>
        <Inventory desk={desk} />
      </section>
    </fieldset>
  )
}

/** The armor and the two hands, each with its way into the Builder's choice. */
function Worn({ desk }: { desk: Desk }) {
  const { c, d, readOnly } = desk
  const hands = handsFull(c) && d.primary ? `${d.primary.name} takes both hands` : 'Nothing'
  const rows = [
    ['Armor', 'armor', d.armor?.name ?? 'None'],
    ['Primary', 'primary', d.primary?.name ?? 'Nothing'],
    ['Secondary', 'secondary', d.secondary?.name ?? hands]
  ] as const
  return (
    <ul className="wear">
      {rows.map(([slot, step, name]) => (
        <li key={slot}>
          <span className="wear-what">
            <small>{slot}</small>
            {step === 'armor' && d.armor ? <ArmorName armor={d.armor}>{name}</ArmorName> : name}
          </span>
          {step === 'primary' && d.cls?.slug === 'brawler' && d.primary?.slug && (
            <PutAway desk={desk} />
          )}
          {!readOnly && (
            <a
              className="lnk"
              href={href.build(c.id, step)}
              aria-label={`Change ${slot.toLowerCase()}`}
            >
              Change
            </a>
          )}
        </li>
      ))}
    </ul>
  )
}

/**
 * Gold as the paper sheet has it: a row of marks each for handfuls, bags and the chest, with its
 * count. Tech-based campaigns trade in Credits instead (SRD p.196).
 */
function Gold({ desk: { c, play } }: { desk: Desk }) {
  if (has(c.campaign?.rules, 'tech.credits')) return null
  const { gold } = c.play
  return (
    <>
      <h2>Gold</h2>
      <div className="gold-box">
        {GOLD.map(([key, label, max, kind]) => (
          <div key={key} className="gold-row">
            <b>{gold[key]}</b>
            <span>{gold[key] === 1 ? label.replace(/s$/, '') : label}</span>
            <Track
              kind={kind}
              label={label}
              value={gold[key]}
              max={max}
              onChange={n => play({ gold: { ...gold, [key]: n } })}
            />
          </div>
        ))}
      </div>
    </>
  )
}
