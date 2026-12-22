/** What a character carries, as cards: weapon and armor slots, in the shared card frame. */
import { Button } from 'kithtown/ui/react/button'
import type { ReactNode } from 'react'
import { type Derived, TRAITS } from './character'
import { gearPath } from './homebrew'
import { Calc, cap, Mark, PlayCard } from './marks'
import type { RollAsk } from './rollAsk'
import { stanceAttack } from './stances'
import { type SheetWeapon, signed } from './stats'

/** A slot on the sheet for one piece of equipment: a well that an item card sits in. */
export function EquipSlot({
  slot,
  empty,
  change,
  bare,
  children
}: {
  slot: string
  empty: ReactNode
  /** Where this slot's item is chosen. */
  change?: string
  /** In a list that names it already: no heading of its own. */
  bare?: boolean
  children?: ReactNode
}) {
  return (
    <div className={`equip-slot${children ? '' : ' is-empty'}`}>
      {!bare && (
        <h2 className="pane-head">
          {slot}
          {change && (
            <a className="stat-label" href={change}>
              Change
            </a>
          )}
        </h2>
      )}
      {children || <p className="equip-empty">{empty}</p>}
    </div>
  )
}

/**
 * A weapon or armor as a card of its own, in the shared frame. Its header alone
 * (Shortform) says everything needed in a fight; Full adds the feature text.
 */
function ItemCard({
  kind,
  name,
  href: link,
  tier,
  type,
  lines,
  badge,
  badgeTitle,
  page,
  shut,
  fold,
  note,
  foot,
  action,
  children
}: {
  kind: 'weapon' | 'armor'
  name: string
  href?: string
  tier: number
  type?: ReactNode
  lines?: { what?: ReactNode; how: ReactNode }
  badge?: ReactNode
  badgeTitle?: string
  page?: number
  shut?: boolean
  fold?: () => void
  note?: ReactNode
  foot?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <PlayCard
      className="item"
      color={`var(--kind-${kind})`}
      glyph={kind}
      banner={{ label: 'Tier', value: tier }}
      name={name}
      href={link}
      type={type}
      {...(lines ? { lines } : {})}
      badge={badge}
      badgeTitle={badgeTitle}
      page={page}
      shut={shut}
      fold={fold}
      note={note}
      foot={foot}
      action={action}
    >
      {children}
    </PlayCard>
  )
}

/** Powerful and Massive: "roll an additional damage die and discard the lowest result". */
const rollsExtra = (w: SheetWeapon) =>
  /roll an additional damage die and discard the lowest/i.test(w.feature?.text ?? '')

export function WeaponSlot({
  slot,
  w,
  d,
  empty,
  shut,
  fold,
  change,
  note,
  foot,
  action,
  bare,
  roll
}: {
  slot: string
  w: SheetWeapon | undefined
  d: Derived
  empty?: string
  shut?: boolean
  fold?: () => void
  change?: string
  note?: ReactNode
  foot?: ReactNode
  /** In the card's header, in place of its Roll. */
  action?: ReactNode
  bare?: boolean
  /** On the sheet: hands an attack with this weapon to the dice tray. */
  roll?: (ask: RollAsk) => void
}) {
  if (!w) return <EquipSlot slot={slot} change={change} empty={empty ?? 'Nothing equipped'} />
  /** The traits it can attack with: its own, a Spellcast trait, or any (Brawler's Strike). */
  const own = TRAITS.find(t => t === w.trait)
  const choices = own ? [own] : w.trait === 'spellcast' ? d.spellcastTraits : [...TRAITS]
  const trait = choices.length === 1 ? choices[0] : undefined
  const mod = trait ? d.traits[trait] : null
  const several =
    choices.length === TRAITS.length
      ? 'Any trait'
      : choices.map(cap).join(' or ') || 'No Spellcast trait'
  const steady = stanceAttack(d)
  const attack = mod ? steady.reduce((n, p) => n + p.value, mod.value + w.attackBonus) : null
  const why = mod
    ? [
        `${signed(mod.value)} ${cap(trait ?? '')}`,
        ...(w.attackBonus ? [`${signed(w.attackBonus)} ${w.feature?.name}`] : []),
        ...steady.map(p => `${signed(p.value)} ${p.label}`)
      ]
    : [choices.length ? 'Uses a trait of your choice' : 'Attacks with a Spellcast trait: none yet']
  const kind = w.type === 'physical or magic' ? 'phy or mag' : w.type === 'physical' ? 'phy' : 'mag'
  return (
    <EquipSlot slot={slot} change={change} empty="" {...(bare ? { bare } : {})}>
      <ItemCard
        kind="weapon"
        name={w.name}
        href={gearPath('weapons', w.slug)}
        tier={w.tier}
        lines={{
          what: w.feature && <span title={w.feature.text}>{w.feature.name}</span>,
          how: (
            <>
              <span>{w.range}</span>
              <Calc lines={why} total={attack === null ? undefined : signed(attack)}>
                {attack === null ? several : `${signed(attack)} ${cap(trait ?? '')}`}
              </Calc>
            </>
          )
        }}
        badge={
          <Calc
            end
            lines={[
              `${w.dice} on the weapon`,
              `Proficiency ${d.proficiency} multiplies the dice`,
              ...(d.rollBonus ? [`${signed(d.rollBonus)} Gifted`] : []),
              ...(d.shadowBonus ? [`${signed(d.shadowBonus)} Shadow-Touched`] : []),
              ...(d.stance?.damage ? [`${signed(d.stance.damage)} Favored stance`] : []),
              ...(d.trainingBonus && w.type.includes('physical')
                ? [`${signed(d.trainingBonus)} Combat Training${w.magic ? ', physical only' : ''}`]
                : [])
            ]}
            total={w.damage}
          >
            {w.damage} <small>{kind}</small>
          </Calc>
        }
        badgeTitle={undefined}
        page={w.page}
        shut={shut}
        fold={fold}
        note={note}
        foot={foot}
        action={
          action ??
          (roll && (
            <Button native size="sm">
              <button
                type="button"
                className="mini pcard-roll"
                onClick={() =>
                  roll({
                    label: `${w.name} attack`,
                    parts: [
                      ...(mod && trait ? [{ label: cap(trait), value: mod.value }] : []),
                      ...(w.attackBonus
                        ? [{ label: w.feature?.name ?? 'Weapon', value: w.attackBonus }]
                        : [])
                    ],
                    ...(choices.length > 1 ? { traits: choices } : {}),
                    damage: {
                      notation: w.damage,
                      type: kind,
                      ...(w.range === 'Melee' ? { melee: true } : {}),
                      ...(w.magic ? { magic: w.magic } : {}),
                      ...(rollsExtra(w) ? { extra: w.feature?.name } : {})
                    }
                  })
                }
                aria-label={`Roll ${w.name} attack`}
                title={`Attack roll: 2d12${attack === null ? '' : ` ${signed(attack)}`}, damage ${w.damage}`}
              >
                Roll
              </button>
            </Button>
          ))
        }
      >
        <p className="item-line">
          {slot} weapon{w.burden ? `, ${w.burden.toLowerCase()}` : ''}. Attack with{' '}
          <b>{attack === null ? several.toLowerCase() : `${cap(trait ?? '')} ${signed(attack)}`}</b>{' '}
          at <b>{w.range}</b> range for <b>{w.damage}</b> {w.type} damage.
        </p>
        {w.feature && (
          <div className="feat">
            <b>{w.feature.name}.</b> {w.feature.text}
          </div>
        )}
        {w.notes.map(n => (
          <div key={n.name} className="feat">
            <b>{n.name}</b> <i>(from your secondary)</i>
            <b>.</b> {n.text}
          </div>
        ))}
      </ItemCard>
    </EquipSlot>
  )
}

export function ArmorSlot({ d, change }: { d: Derived; change?: string }) {
  return (
    <EquipSlot
      slot="Armor"
      change={change}
      empty="Unarmored: Major is your level, Severe is twice your level"
    >
      {d.armor && (
        <ItemCard
          kind="armor"
          name={d.armor.name}
          href={gearPath('armor', d.armor.slug)}
          tier={d.armor.tier}
          type={
            <>
              Armor · Base {d.armor.thresholds.major} / {d.armor.thresholds.severe}
            </>
          }
          badge={
            <>
              {d.armor.baseScore}
              <Mark kind="armor" on />
            </>
          }
          badgeTitle="Base Armor Score"
          page={d.armor.source.page || undefined}
        >
          <p className="item-line">
            Base thresholds{' '}
            <b>
              {d.armor.thresholds.major} / {d.armor.thresholds.severe}
            </b>
            , base Armor Score <b>{d.armor.baseScore}</b>.
          </p>
          {d.armor.feature && (
            <div className="feat">
              <b>{d.armor.feature.name}.</b> {d.armor.feature.text}
            </div>
          )}
        </ItemCard>
      )}
    </EquipSlot>
  )
}
