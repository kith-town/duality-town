/** What a character attacks with, on the sheet's Play page: a block to each, and its Attack. */
import type { ReactNode } from 'react'
import { cap } from '../lib/words'
import { allCounted } from './abilities'
import { type Derived, TRAITS } from './character'
import { gearPath } from './homebrew'
import { Md } from './marks'
import { Note } from './Note'
import type { RollAsk } from './rollAsk'
import { weaponAsk, weaponTraits } from './rollAsks'
import { stanceAttack } from './stances'
import { damageFormula, type SheetWeapon, signed } from './stats'

/** Something that attacks: its name, its damage, how it hits, and what else it does. */
export function AttackBlock({
  name,
  heading,
  damage,
  prof,
  sum,
  how,
  attack,
  children
}: {
  name: string
  /** The name with its note. */
  heading: ReactNode
  damage: string | undefined
  /** The Proficiency in the damage: how many of each die it rolls. */
  prof: number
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
          text={damage && damageFormula(damage)}
          lines={sum ?? []}
          total={damage}
        >
          {damage && <Dice notation={damage} prof={prof} />}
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

/** Damage, in a gold ring where the Proficiency counts its dice, as gold is the number over the
    weapons. The ring holds all of it: around a part, it reads as a badge beside a broken number. */
function Dice({ notation, prof }: { notation: string; prof: number }) {
  const counted = notation.match(/\d+(?=d\d)/g)?.some(n => Number(n) === prof)
  return counted ? <span className="prof">{notation}</span> : notation
}

/** The damage a die, a weapon or a beast deals, before anything is added to it. */
type Dealt = Pick<SheetWeapon, 'name' | 'dice' | 'type' | 'magic'>

/** What a damage adds up from: the Proficiency, the dice it counts, and what is added to them. */
export const damageSum = (w: Dealt, d: Derived): string[] => [
  `${d.proficiency} Proficiency`,
  `${w.dice} ${w.name}`,
  ...(d.rollBonus ? [`${signed(d.rollBonus)} Gifted`] : []),
  ...(d.shadowBonus ? [`${signed(d.shadowBonus)} Shadow-Touched`] : []),
  ...d.picked.damage.map(p => `${signed(p.value)} ${p.label}`),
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
  /** Absent where nobody may roll it: a GM's hands. */
  roll: ((ask: RollAsk) => void) | undefined
}) {
  const { total, words, lines } = attackOf(w, d)
  const { feature } = w
  const counted = feature && allCounted(feature.text)
  const burden = w.burden ? `, ${w.burden}` : ''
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
      prof={d.proficiency}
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
      attack={
        roll && {
          title: `Attack roll: 2d12${total === null ? '' : ` ${signed(total)}`}, damage ${w.damage}`,
          press: () => roll(weaponAsk(w, d))
        }
      }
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
