/** What a character carries, as cards: weapon and armor slots, then the inventory. */
import { Button } from 'kithtown/ui/react/button'
import { type ReactNode, useState } from 'react'
import {
  type Character,
  type Derived,
  type Item,
  item,
  MAX_QTY,
  type Play,
  TRAITS
} from './character'
import { gearPath } from './homebrew'
import { Calc, cap, Mark, PlayCard } from './marks'
import { NOUN } from './rests'
import type { RollAsk } from './rollAsk'
import { rollDamage } from './rolls'
import type { PlayFn } from './Sheet'
import { ECard } from './SheetCards'
import { potionOf, withoutOne } from './selfCare'
import { stanceAttack } from './stances'
import { type SheetWeapon, signed } from './stats'

/** A slot on the sheet for one piece of equipment: a well that an item card sits in. */
export function EquipSlot({
  slot,
  empty,
  change,
  children
}: {
  slot: string
  empty: ReactNode
  /** Where this slot's item is chosen. */
  change?: string
  children?: ReactNode
}) {
  return (
    <div className={`equip-slot${children ? '' : ' is-empty'}`}>
      <h2 className="pane-head">
        {slot}
        {change && (
          <a className="stat-label" href={change}>
            Change
          </a>
        )}
      </h2>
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
    <EquipSlot slot={slot} change={change} empty="">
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

export function ArmorSlot({
  d,
  shut,
  fold,
  change
}: {
  d: Derived
  shut?: boolean
  fold?: () => void
  change?: string
}) {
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
          shut={shut}
          fold={fold}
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

export function Inventory({ c, d, play }: { c: Character; d: Derived; play: PlayFn }) {
  const [editing, setEditing] = useState<number | null>(null)
  const starting = d.startingItems.filter(item => !c.play.spent.includes(item))
  const items = c.play.inventory
  const put = (next: Item[]) => play({ inventory: next })
  /** A potion's Use: rolls its dice, clears the marks and takes one from the bag. */
  const drink = (name: string, taken: () => Partial<Play>) => {
    const potion = potionOf(name)
    if (!potion) return null
    return (
      <Button native size="sm">
        <button
          type="button"
          className="mini"
          disabled={c.play[potion.clears] === 0}
          title={`Clear ${potion.dice} ${NOUN[potion.clears]}`}
          aria-label={`Use ${name}`}
          onClick={() => {
            const rolled = rollDamage(potion.dice, false)?.total ?? 0
            const cleared = Math.min(rolled, c.play[potion.clears])
            play(
              { ...taken(), [potion.clears]: c.play[potion.clears] - cleared },
              `${name}: rolled ${rolled}`
            )
            setEditing(null)
          }}
        >
          Use
        </button>
      </Button>
    )
  }
  return (
    <ECard kind="gear" type="Inventory">
      <ul className="inv">
        {starting.map(name => (
          <li key={name}>
            <span className="inv-name">{name}</span>
            {drink(name, () => ({ spent: [...c.play.spent, name] }))}
            <Button native size="sm">
              <button
                type="button"
                className="x"
                aria-label={`Remove ${name}`}
                onClick={() => play({ spent: [...c.play.spent, name] })}
              >
                ×
              </button>
            </Button>
          </li>
        ))}
        {items.map((it, i) =>
          editing === i ? (
            <li key={`${it.name}-${i}`} className="inv-editing">
              <ItemForm
                start={it}
                label={`Edit ${it.name}`}
                submit="Save"
                onSubmit={next => {
                  put(items.map((x, j) => (j === i ? next : x)))
                  setEditing(null)
                }}
                onCancel={() => setEditing(null)}
                onRemove={() => {
                  put(items.filter((_, j) => j !== i))
                  setEditing(null)
                }}
              />
            </li>
          ) : (
            <li key={`${it.name}-${i}`} className="inv-own">
              <Button native>
                <button
                  type="button"
                  className="inv-item"
                  aria-label={`Edit ${it.name}`}
                  onClick={() => setEditing(i)}
                >
                  <span className="inv-name">
                    {it.name}
                    {it.qty > 1 && <span className="inv-qty"> ×{it.qty}</span>}
                  </span>
                  {it.note && <span className="inv-note">{it.note}</span>}
                </button>
              </Button>
              {drink(it.name, () => ({ inventory: withoutOne(items, i) }))}
              <Button native size="sm">
                <button
                  type="button"
                  className="x"
                  aria-label={it.qty > 1 ? `Remove one ${it.name}` : `Remove ${it.name}`}
                  onClick={() => {
                    put(withoutOne(items, i))
                    setEditing(null)
                  }}
                >
                  ×
                </button>
              </Button>
            </li>
          )
        )}
      </ul>
      {editing === null && (
        <ItemForm label="Add an item" submit="Add" onSubmit={next => put([...items, next])} />
      )}
    </ECard>
  )
}

/** Name, count and note for an item the player writes in, new or already held. */
function ItemForm({
  start,
  label,
  submit,
  onSubmit,
  onCancel,
  onRemove
}: {
  start?: Item
  label: string
  submit: string
  onSubmit: (it: Item) => void
  onCancel?: () => void
  onRemove?: () => void
}) {
  const [name, setName] = useState(start?.name ?? '')
  const [note, setNote] = useState(start?.note ?? '')
  const [qty, setQty] = useState(start?.qty ?? 1)
  const ok = name.trim() !== ''
  return (
    <form
      className="inv-add"
      aria-label={label}
      onSubmit={e => {
        e.preventDefault()
        if (!ok) return
        onSubmit(item(name, note, qty))
        if (!start) {
          setName('')
          setNote('')
          setQty(1)
        }
      }}
      onKeyDown={e => {
        if (e.key === 'Escape' && onCancel) onCancel()
      }}
    >
      <div className="inv-row">
        <input
          className="inv-in"
          value={name}
          placeholder={start ? 'Name' : 'Add an item'}
          aria-label={start ? 'Item name' : 'Add an item'}
          maxLength={80}
          // biome-ignore lint/a11y/noAutofocus: the player just asked to edit this item
          autoFocus={!!start}
          onChange={e => setName(e.target.value)}
        />
        {!start && (
          <Button native size="sm">
            <button type="submit" className="mini" disabled={!ok}>
              {submit}
            </button>
          </Button>
        )}
      </div>
      {(start || ok) && (
        <div className="inv-row">
          <span className="inv-count">
            <Button native>
              <button
                type="button"
                aria-label="One fewer"
                disabled={qty <= 1}
                onClick={() => setQty(n => Math.max(1, n - 1))}
              >
                −
              </button>
            </Button>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_QTY}
              value={qty}
              aria-label="How many"
              onChange={e => setQty(Number(e.target.value) || 1)}
            />
            <Button native>
              <button
                type="button"
                aria-label="One more"
                disabled={qty >= MAX_QTY}
                onClick={() => setQty(n => Math.min(MAX_QTY, n + 1))}
              >
                +
              </button>
            </Button>
          </span>
          <input
            className="inv-in"
            value={note}
            placeholder="Note (optional)"
            aria-label="Note"
            maxLength={200}
            onChange={e => setNote(e.target.value)}
          />
        </div>
      )}
      {start && (
        <div className="inv-row inv-actions">
          {onRemove && (
            <Button native size="sm">
              <button type="button" className="mini inv-remove" onClick={onRemove}>
                Remove
              </button>
            </Button>
          )}
          {onCancel && (
            <Button native size="sm">
              <button type="button" className="mini" onClick={onCancel}>
                Cancel
              </button>
            </Button>
          )}
          <Button native size="sm">
            <button type="submit" className="mini" disabled={!ok}>
              {submit}
            </button>
          </Button>
        </div>
      )}
    </form>
  )
}
