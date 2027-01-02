/** Step one of a roll: everything this character can roll now, in the groups Roll lists them in. */
import { roll as rollDice } from '@randsum/roller'
import { cap } from '../lib/words'
import { contextOf } from './abilities'
import type { Character, Derived, Play } from './character'
import { focusOf, holdPool, prayerCount, rollPrayer } from './classPools'
import { spellsOf } from './marks'
import { heldFeatures } from './party'
import { useKey } from './rests'
import type { RollAsk } from './rollAsk'
import {
  askBonus,
  beastAsk,
  canPay,
  cardAsk,
  cardVerb,
  companionAsk,
  featureAttack,
  featureRolls,
  weaponAsk
} from './rollAsks'
import { stanceAttack } from './stances'
import { signed } from './stats'

/** Dice with nothing to choose: thrown as they are picked, and marked at once. */
export type Thrown = { patch: Partial<Play>; line: string }

export type Choice = {
  name: string
  note: string
  /** What it adds, or what it costs. */
  value?: string | undefined
  /** Why it can't be rolled now. */
  off?: string | undefined
} & (
  | { ask: RollAsk }
  | { toss: () => Thrown }
  /** Made in a window of its own. */
  | { death: true }
)

export type ChoiceGroup = { name: string; picks: Choice[] }

const REFOCUSED = useKey('rest', 'focus', 0)

/** "1d6 magic": some dice, and the type of damage they deal. */
export const inFull = (notation: string, type: string) =>
  `${notation} ${type === 'physical or magic' ? 'either type' : type}`.trim()

const bonus = (ask: RollAsk, d: Derived, more = 0) => {
  const n = askBonus(ask, d)
  return n === null ? undefined : signed(n + more)
}

/** What the moment asks for: the last Hit Point's move, and a new session's Prayer Dice. */
function calledFor(c: Character, d: Derived, dies: boolean): Choice[] {
  const { play } = c
  const last = dies && (d.hp?.value ?? 0) > 0 && play.hp >= (d.hp?.value ?? 0)
  const prayers = play.prayer ? 0 : (prayerCount(d) ?? 0)
  return [
    ...(last && !play.death
      ? [{ name: 'A death move', note: 'Your last Hit Point is marked', death: true as const }]
      : []),
    ...(prayers
      ? [
          {
            name: 'Prayer Dice',
            note: `${prayers}d4 to hold for this session`,
            toss: (): Thrown => {
              const dice = rollPrayer(d, () => rollDice('1d4').total) ?? []
              return { patch: { prayer: dice }, line: `You hold ${dice.join(', ')}.` }
            }
          }
        ]
      : [])
  ]
}

function attacks(c: Character, d: Derived): Choice[] {
  const steady = stanceAttack(d).reduce((n, p) => n + p.value, 0)
  const slots = d.companion?.stressSlots ?? 0
  /** With its last Stress marked, a companion leaves the scene (SRD p.22). */
  const away = slots > 0 && c.play.companionStress >= slots
  const features = heldFeatures(d).map(f => featureAttack(f.name, d))
  const asks = [
    ...(d.beast ? [beastAsk(d)] : [d.primary, d.secondary].map(w => w && weaponAsk(w, d))),
    ...features,
    away ? null : companionAsk(c, d)
  ]
  return asks.flatMap(ask =>
    ask?.damage
      ? [
          {
            name: ask.name ?? ask.label,
            note: [ask.range, inFull(ask.damage.notation, ask.damage.type)]
              .filter(Boolean)
              .join(', '),
            value: bonus(ask, d, steady),
            off: canPay(ask, c, d) ? undefined : 'No Focus held',
            ask
          }
        ]
      : []
  )
}

/** The loadout's cards that roll. */
function cards(d: Derived, verb: string): Choice[] {
  return d.loadout.flatMap(k => {
    const ask = cardVerb(k) === verb ? cardAsk(k, d) : null
    return ask
      ? [
          {
            name: k.name,
            note: spellsOf(k.text).join(', ') || `${cap(k.domain)} ${k.type}`,
            value: ask.only ? undefined : bonus(ask, d),
            ask
          }
        ]
      : []
  })
}

function features(c: Character, d: Derived): Choice[] {
  const focus = focusOf(c, d)
  const instinct = Math.max(0, contextOf(d).traits.instinct ?? 0)
  const used = c.play.used ?? []
  return [
    ...featureRolls(c, d).map(({ ask, note, off }) => ({ name: ask.label, note, off, ask })),
    ...(focus
      ? [
          {
            name: 'Refocus',
            note: 'Clear your Focus track, then roll a number of d6s equal to your Instinct and gain Focus equal to the highest result rolled.',
            off: used.includes(REFOCUSED)
              ? 'Used until you rest'
              : instinct
                ? undefined
                : 'Your Instinct is 0 or lower',
            toss: (): Thrown => {
              const dice = Array.from({ length: instinct }, () => rollDice('1d6').total)
              const held = Math.min(focus.max, Math.max(...dice))
              return {
                patch: { ...holdPool(c.play, focus, held), used: [...used, REFOCUSED] },
                line: `Rolled ${dice.join(', ')}. You hold ${held} Focus.`
              }
            }
          }
        ]
      : []),
    ...(focus && d.stance?.slug === 'invigorating'
      ? [
          {
            name: 'Invigorating stance',
            note: 'On a successful attack, roll a d4. On a result of 4, gain a Focus.',
            off: focus.held >= focus.max ? 'Your Focus is full' : undefined,
            toss: (): Thrown => {
              const n = rollDice('1d4').total
              return n === 4
                ? { patch: holdPool(c.play, focus, focus.held + 1), line: 'A 4: you gain a Focus.' }
                : { patch: {}, line: `A ${n}: no Focus.` }
            }
          }
        ]
      : [])
  ]
}

/** The groups above the six traits, and the one under them. Empty ones are left out. */
export function rollPicks(
  c: Character,
  d: Derived,
  /** Whether a death move is this reader's to make: never the GM's, rolling for a player who is out. */
  dies = true
): { above: ChoiceGroup[]; below: ChoiceGroup[] } {
  const full = (groups: ChoiceGroup[]) => groups.filter(g => g.picks.length)
  return {
    above: full([
      { name: 'Called for now', picks: calledFor(c, d, dies) },
      { name: 'Attack', picks: attacks(c, d) },
      { name: 'Cast', picks: cards(d, 'Cast') },
      { name: 'Use a card', picks: cards(d, 'Use') }
    ]),
    below: full([{ name: 'Your features', picks: features(c, d) }])
  }
}
