/** What a character attacks with, on the sheet's Play page: a block to each, and its Attack. */
import type { ReactNode } from 'react'
import { allCounted } from './abilities'
import { type Derived, TRAITS } from './character'
import { gearPath } from './homebrew'
import { cap, Md } from './marks'
import { Note } from './Note'
import type { RollAsk } from './rollAsk'
import { weaponAsk, weaponTraits } from './rollAsks'
import { stanceAttack } from './stances'
import { type SheetWeapon, signed } from './stats'

/** Something that attacks: its name, its damage, how it hits, and what else it does. */
export function AttackBlock({
  name,
  heading,
  damage,
  sum,
  how,
  attack,
  children
}: {
  name: string
  /** The name with its note. */
  heading: ReactNode
  damage: string | undefined
  /** What the damage adds up from. */
  sum?: string[]
  how: ReactNode
  /** Its Attack: what it rolls, for a tooltip; without `press` it can't attack now. */
  attack?: { title?: string | undefined; press?: (() => void) | undefined } | undefined
  children?: ReactNode
}) {
  return (
    <article className="wp">
      <header className="blk-head">
        {heading}
        <Note
          className="num wp-damage"
          label={`${name}: ${damage} damage`}
          title="Damage"
          lines={sum ?? []}
          total={damage}
        >
          {damage}
        </Note>
      </header>
      <div className="wp-how">
        <span>{how}</span>
        {attack && (
          <button
            type="button"
            className="go"
            disabled={!attack.press}
            aria-label={`Attack with ${name}`}
            title={attack.title}
            onClick={attack.press}
          >
            Attack
          </button>
        )}
      </div>
      {children}
    </article>
  )
}

/** The dice a weapon's damage starts from, and what multiplies and adds to them. */
export const damageSum = (w: SheetWeapon, d: Derived): string[] => [
  `${w.dice} on the weapon`,
  `Proficiency ${d.proficiency} multiplies the dice`,
  ...(d.rollBonus ? [`${signed(d.rollBonus)} Gifted`] : []),
  ...(d.shadowBonus ? [`${signed(d.shadowBonus)} Shadow-Touched`] : []),
  ...(d.stance?.damage ? [`${signed(d.stance.damage)} Favored stance`] : []),
  ...(d.trainingBonus && w.type.includes('physical')
    ? [`${signed(d.trainingBonus)} Combat Training${w.magic ? ', physical only' : ''}`]
    : [])
]

/** What a weapon adds to its attack roll: the trait it uses, or the ones it can. */
export function attackOf(w: SheetWeapon, d: Derived) {
  const choices = weaponTraits(w, d)
  const trait = choices.length === 1 ? choices[0] : undefined
  const mod = trait ? d.traits[trait] : null
  const steady = stanceAttack(d)
  if (!mod || !trait)
    return {
      total: null,
      words:
        choices.length === TRAITS.length
          ? 'any trait'
          : choices.map(cap).join(' or ') || 'no Spellcast trait yet',
      lines: []
    }
  const total = steady.reduce((n, p) => n + p.value, mod.value + w.attackBonus)
  return {
    total,
    words: `${cap(trait)} ${signed(total)}`,
    lines: [
      `${signed(mod.value)} ${cap(trait)}`,
      ...(w.attackBonus ? [`${signed(w.attackBonus)} ${w.feature?.name}`] : []),
      ...steady.map(p => `${signed(p.value)} ${p.label}`)
    ]
  }
}

export function WeaponBlock({
  slot,
  w,
  d,
  roll
}: {
  slot: 'Primary' | 'Secondary'
  w: SheetWeapon
  d: Derived
  roll: (ask: RollAsk) => void
}) {
  const { total, words, lines } = attackOf(w, d)
  const { feature } = w
  const counted = feature && allCounted(feature.text)
  const burden = w.burden ? `, ${w.burden.toLowerCase()}` : ''
  return (
    <AttackBlock
      name={w.name}
      heading={
        <Note
          as="h3"
          title={w.name}
          text={`Tier ${w.tier}. ${slot} weapon${burden}.${
            counted ? ` ${feature.name}: ${feature.text.replace(/\.$/, '')}.` : ''
          }`}
          page={w.page}
          href={gearPath('weapons', w.slug)}
        >
          {w.name}
        </Note>
      }
      damage={w.damage}
      sum={damageSum(w, d)}
      how={
        <>
          {w.range},{' '}
          {lines.length > 1 ? (
            <Note title="Attack roll" lines={lines} total={signed(total ?? 0)}>
              {words}
            </Note>
          ) : (
            words
          )}
          , {w.type}
        </>
      }
      attack={{
        title: `Attack roll: 2d12${total === null ? '' : ` ${signed(total)}`}, damage ${w.damage}`,
        press: () => roll(weaponAsk(w, d))
      }}
    >
      <p className="from print-only">
        {slot} weapon{burden}, tier {w.tier}
        {w.page ? `, SRD p.${w.page}` : ''}
      </p>
      {feature && (
        <p className={counted ? 'print-only' : undefined}>
          <b>{feature.name}:</b> <Md text={feature.text} inline />
        </p>
      )}
      {w.notes.map(n => (
        <p key={n.name}>
          <b>{n.name}</b> (from your secondary): <Md text={n.text} inline />
        </p>
      ))}
    </AttackBlock>
  )
}
