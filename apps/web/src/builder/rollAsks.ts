/** What each thing on the sheet asks the dice tray to roll: one place, for its own button and for Roll's list. */

import { cap } from '../lib/words'
import { cardDice, diceContext, notationOf } from './cardDice'
import { type Character, type Derived, TRAITS, type Trait } from './character'
import { favorOf, focusOf, formOf, patronDie } from './classPools'
import type { DomainCard } from './data'
import { working } from './marks'
import { heldFeatures } from './party'
import { useKey } from './rests'
import type { RollAsk } from './rollAsk'
import { addFlat, type SheetWeapon, signed } from './stats'

/** Powerful and Massive: "roll an additional damage die and discard the lowest result". */
const rollsExtra = (w: SheetWeapon) =>
  /roll an additional damage die and discard the lowest/i.test(w.feature?.text ?? '')

/** The traits a weapon can attack with: its own, a Spellcast trait, or any (Brawler's Strike). */
export function weaponTraits(w: SheetWeapon, d: Derived): Trait[] {
  const own = TRAITS.find(t => t === w.trait)
  return own ? [own] : w.trait === 'spellcast' ? d.spellcastTraits : [...TRAITS]
}

export function weaponAsk(w: SheetWeapon, d: Derived): RollAsk {
  const choices = weaponTraits(w, d)
  const trait = choices.length === 1 ? choices[0] : undefined
  const mod = trait ? d.traits[trait] : null
  return {
    label: `${w.name} attack`,
    name: w.name,
    range: w.range,
    parts: [
      ...(mod && trait ? [{ label: cap(trait), value: mod.value }] : []),
      ...(w.attackBonus ? [{ label: w.feature?.name ?? 'Weapon', value: w.attackBonus }] : [])
    ],
    ...(choices.length > 1 ? { traits: choices } : {}),
    damage: {
      notation: w.damage,
      type: w.type,
      ...(w.range === 'Melee' ? { melee: true } : {}),
      ...(w.magic ? { magic: w.magic } : {}),
      ...(rollsExtra(w) && w.feature ? { extra: w.feature.name } : {})
    }
  }
}

/** The attack of the Beastform the Druid is in. */
export function beastAsk(d: Derived): RollAsk | null {
  const { beast: b, beastAttack: w } = d
  if (!b || !w) return null
  const mod = d.traits[b.trait]
  return {
    label: `${b.name} attack`,
    name: b.name,
    range: w.range,
    parts: mod ? [{ label: cap(b.trait), value: mod.value }] : [],
    damage: { notation: w.damage, type: w.type }
  }
}

/** A Ranger's companion, commanded with a Spellcast Roll. */
export function companionAsk(c: Character, d: Derived): RollAsk | null {
  const { companion: k } = c
  const s = d.companion
  if (!k || !s) return null
  // It gains what applies to the ranger's own attacks (SRD p.22), their damage bonuses too.
  const bonus = diceContext(d)
  const name = k.name || 'Companion'
  return {
    label: `${name}: Spellcast Roll`,
    name,
    about: 'Make a Spellcast Roll to connect with your companion and command them to take action.',
    range: s.range,
    parts: [],
    traits: d.spellcastTraits,
    damage: {
      notation: addFlat(
        `${d.proficiency}${s.die}`,
        (bonus.damage ?? 0) + (k.damageType === 'physical' ? (bonus.physical ?? 0) : 0)
      ),
      type: k.damageType
    },
    experiences: s.experiences
  }
}

export function traitAsk(t: Trait, d: Derived): RollAsk {
  return {
    label: d.spellcastTraits.includes(t) ? `${cap(t)} or Spellcast` : cap(t),
    about: working(d.traits[t]).join(', '),
    parts: [{ label: cap(t), value: d.traits[t]?.value ?? 0 }],
    open: true
  }
}

/** A roll an Experience fits: which trait it is made with is still to say. */
export function experienceAsk(
  e: { index: number; name: string; value: number },
  hope: number
): RollAsk {
  return {
    label: e.name,
    about: hope
      ? `Choose the trait. The Experience adds ${signed(e.value)} for a Hope.`
      : 'Choose the trait. You have no Hope to add the Experience with.',
    parts: [],
    traits: [...TRAITS],
    open: true,
    experience: e.index
  }
}

/** A domain card's roll: its Spellcast Roll, or the trait it names, and the dice its text asks for. */
export function cardAsk(card: DomainCard, d: Derived): RollAsk | null {
  const text = card.text.replace(/\*/g, '')
  const reacts = /reaction roll [^.]*?using your Spellcast trait/i.test(text)
  /** The trait the card names for its own roll: "make a Strength Roll", not "when you make". */
  const named = TRAITS.find(t => new RegExp(`(?<!when you )make an? ${t} Roll`, 'i').test(text))
  // Nature's Tongue asks for Instinct first, and speaks of Spellcast Rolls after.
  const cast = text.search(/Spellcast Roll/i)
  const first = named ? text.search(new RegExp(`make an? ${named} Roll`, 'i')) : -1
  const spell = !!d.spellcastTrait && (reacts || (cast >= 0 && !(named && first < cast)))
  const rolls = spell ? d.spellcastTraits : named ? [named] : []
  const dice = cardDice(card.text, diceContext(d))
  if (!rolls.length && !dice.length) return null
  return {
    label: spell ? `Spellcast: ${card.name}` : card.name,
    name: card.name,
    parts: [],
    ...(rolls.length ? { traits: rolls } : { only: true }),
    ...(reacts && !/Spellcast Roll/i.test(text) ? { reaction: true } : {}),
    ...(dice.length ? { dice } : {})
  }
}

/** A spell is cast; an ability is used. */
export const cardVerb = (card: DomainCard) => (card.type === 'ability' ? 'Use' : 'Cast')

/** The best number the ask's traits and parts give it, as a list shows it. */
export function askBonus(ask: RollAsk, d: Derived): number | null {
  const traits = (ask.traits ?? []).map(t => d.traits[t]?.value ?? 0)
  if (!traits.length && !ask.parts.length) return null
  return ask.parts.reduce((n, p) => n + p.value, traits.length ? Math.max(...traits) : 0)
}

/** The dice an ask rolls, in words, for a button's tooltip. */
export function askTitle(ask: RollAsk, d: Derived): string {
  const bonus = askBonus(ask, d)
  return [
    ...(ask.only ? [] : [`2d12${bonus === null ? '' : ` ${signed(bonus)}`}`]),
    ...(ask.damage ? [`damage ${ask.damage.notation}`] : []),
    ...(ask.dice ?? []).map(x =>
      [notationOf(x), x.type, x.damage ? 'damage' : '', x.per ? `by ${x.per}` : '']
        .filter(Boolean)
        .join(' ')
    )
  ].join(', ')
}

/** The attacks a feature gives: a Vampire's Fangs, a Martial Artist's Focus Cannon. */
export function featureAttack(name: string, d: Derived): RollAsk | null {
  const x = diceContext(d)
  if (name === 'Focus Cannon')
    return {
      label: name,
      range: 'Far',
      parts: [],
      traits: ['instinct'],
      damage: { notation: `${d.proficiency}d20${signed(3 + (x.damage ?? 0))}`, type: 'magic' },
      focus: true
    }
  if (name !== 'Fangs') return null
  const bonus = (x.damage ?? 0) + (x.physical ?? 0)
  return {
    label: 'Fangs attack',
    name,
    range: 'Melee',
    parts: [],
    traits: [...TRAITS],
    damage: { notation: `${d.proficiency}d6${bonus ? signed(bonus) : ''}`, type: 'physical' }
  }
}

/** A feature that rolls dice of its own, what it is for, and why it can't be used now. */
export type FeatureRoll = { ask: RollAsk; note: string; off?: string | undefined }

export function featureRolls(c: Character, d: Derived): FeatureRoll[] {
  const patron = { sides: patronDie(d), flat: 0, type: '', damage: false }
  const used = c.play.used ?? []
  return heldFeatures(d).flatMap(({ name, owner }): FeatureRoll[] => {
    switch (name) {
      case 'Combo Strike':
        return d.comboDie
          ? [
              {
                ask: { label: name, parts: [], only: true, combo: true },
                note: 'After rolling damage on a successful attack with a Melee weapon, you can mark a Stress to start a combo strike.'
              }
            ]
          : []
      case 'Howling Rampage': {
        const wolf = formOf(c, d, 'Wolf Form')
        if (!wolf?.on) return []
        const ask: RollAsk = {
          label: name,
          parts: [],
          only: true,
          dice: [{ count: d.tier, sides: 20, flat: 0, type: 'physical', damage: true }],
          ends: wolf.key,
          apart: true
        }
        return [
          { ask, note: 'When you mark your last Stress while in Wolf Form, you go into a rampage.' }
        ]
      }
      case 'Deathless Embrace':
      case 'Otherworldly Ire':
      case 'Deadly Vengeance': {
        const once = name === 'Deadly Vengeance'
        const use = once ? undefined : useKey('rest', owner, 0)
        const ask: RollAsk = {
          label: name,
          parts: [],
          only: true,
          favor: once ? 'once' : 'each',
          ...(use ? { use } : {}),
          dice: [
            {
              ...patron,
              count: 1,
              per: once ? 'Hit Points marked' : 'Favor spent',
              ...(name === 'Otherworldly Ire' ? { high: true } : { over: 4 })
            }
          ]
        }
        const off =
          use && used.includes(use)
            ? 'Used until you rest'
            : favorOf(c, d)?.held
              ? undefined
              : 'No Favor held'
        return [
          {
            ask,
            note: once
              ? `Spend a Favor, a d${patron.sides} for each HP`
              : `Spend a Favor for each d${patron.sides}`,
            off
          }
        ]
      }
      default:
        return []
    }
  })
}

/** Whether what the ask costs besides Hope can be paid. */
export const canPay = (ask: RollAsk, c: Character, d: Derived) =>
  !ask.focus || (focusOf(c, d)?.held ?? 0) > 0
