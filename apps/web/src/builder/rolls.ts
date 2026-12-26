/**
 * The dice a sheet rolls, and what a roll does to the sheet.
 *
 * Duality Dice (SRD 2.0 p.47-49): a Hope d12 and a Fear d12 plus modifiers.
 * Matching dice are a Critical Success; otherwise the higher die names the roll.
 * An action roll with Hope gains a Hope, a critical also clears a Stress, and a
 * reaction roll does neither (p.49). Critical damage adds the most the damage
 * dice could show (p.50). Every die comes from RANDSUM.
 */
import { announce, roll as rollDualityDice } from '@randsum/games/daggerheart'
import { roll } from '@randsum/roller'

export type Advantage = 'advantage' | 'disadvantage' | null
export type Outcome = 'critical' | 'hope' | 'fear'

export type Duality = {
  hope: number
  fear: number
  /** The advantage d6, signed: negative for disadvantage, 0 for none. */
  die: number
  modifier: number
  total: number
  outcome: Outcome
}

/** RANDSUM's name for each outcome, in this sheet's words. */
const OUTCOME: Record<'critical_hope' | 'hope' | 'fear', Outcome> = {
  critical_hope: 'critical',
  hope: 'hope',
  fear: 'fear'
}

/** Each outcome by RANDSUM's name for it, to have RANDSUM announce a roll made earlier. */
const RESULT: Record<Outcome, 'critical_hope' | 'hope' | 'fear'> = {
  critical: 'critical_hope',
  hope: 'hope',
  fear: 'fear'
}

/**
 * A Duality roll, rolled by `@randsum/games/daggerheart`. A Vampire who spends a
 * Feed token rolls a d20 as the Fear Die (SRD p.45): RANDSUM's `amplifyFear`.
 */
export function rollDuality(modifier: number, advantage: Advantage, fed = false): Duality {
  const r = rollDualityDice({
    modifier,
    amplifyFear: fed,
    ...(advantage ? { rollingWith: advantage === 'advantage' ? 'Advantage' : 'Disadvantage' } : {})
  })
  const { hope, fear, extraDie } = r.details
  return {
    hope: hope.roll,
    fear: fear.roll,
    die: extraDie ? extraDie.advantageRoll - extraDie.disadvantageRoll : 0,
    modifier,
    total: r.total,
    outcome: OUTCOME[r.result]
  }
}

/** RANDSUM's announcement of a roll already made; with a Difficulty, also whether it was met. */
export const announced = (
  r: Pick<Duality, 'total' | 'outcome'>,
  difficulty: number | null = null
): ReturnType<typeof announce> =>
  announce({ total: r.total, result: RESULT[r.outcome] }, difficulty === null ? {} : { difficulty })

/** As the SRD has a player say it (p.48): "13 with Fear", "Critical Success!". */
export const headline = (r: Pick<Duality, 'total' | 'outcome'>): string => announced(r).headline

/** What the roll gives the character: Hope gained and Stress cleared. */
export function gains(outcome: Outcome, reaction: boolean): { hope: number; stress: number } {
  // RANDSUM counts a cleared Stress as a change of -1; the sheet counts Stress cleared.
  const { effects } = announce({ total: 0, result: RESULT[outcome] }, { reaction })
  return { hope: effects.hope ?? 0, stress: 0 - (effects.stress ?? 0) }
}

export type DamageDice = { dice: { count: number; sides: number }[]; flat: number }

/** "2d8+d6+3" as its dice and its flat part; null when it is not dice that can be rolled. */
export function parseDamage(notation: string): DamageDice | null {
  const terms = notation
    .replace(/\s+/g, '')
    .replace(/[−–]/g, '-')
    .match(/[+-]?[^+-]+/g)
  if (!terms) return null
  const out: DamageDice = { dice: [], flat: 0 }
  for (const term of terms) {
    const die = term.match(/^\+?(\d*)d(\d+)$/)
    if (die) {
      const count = Number(die[1] || 1)
      const sides = Number(die[2])
      if (count < 1 || count > 99 || sides < 2 || sides > 100) return null
      out.dice.push({ count, sides })
      continue
    }
    if (!/^[+-]?\d+$/.test(term)) return null
    out.flat += Number(term)
  }
  return out.dice.length ? out : null
}

export type Damage = {
  /** Each die as it fell, with its size. */
  rolled: { sides: number; value: number }[]
  flat: number
  /** Dice rolled and discarded, the lowest: the Aggressive stance's, a Powerful weapon's. */
  dropped?: { sides: number; value: number }[]
  /** The critical's extra: the most the dice could show. */
  critical: number
  total: number
}

/** What a martial stance (SRD p.13) or a Powerful or Massive weapon does to damage dice. */
export type DamageStyle = {
  /** This many more damage dice, as many of the lowest discarded. */
  extra?: number
  /** A 1 counts as the die's highest. */
  ones?: boolean
}

export function rollDamage(
  notation: string,
  critical: boolean,
  style: DamageStyle = {}
): Damage | null {
  const parsed = parseDamage(notation)
  if (!parsed) return null
  const first = parsed.dice[0]
  const dice =
    style.extra && first ? [...parsed.dice, { ...first, count: style.extra }] : parsed.dice
  const thrown = dice.map(({ count, sides }) => roll(`${count}d${sides}`))
  const rolled = thrown.flatMap(r =>
    r.rolls.flatMap(({ rolls, parameters: { sides } }) =>
      rolls.map(value => ({ sides, value: style.ones && value === 1 ? sides : value }))
    )
  )
  const dropped = Array.from({ length: style.extra ?? 0 }, () => {
    const lowest = rolled.findIndex(x => x.value === Math.min(...rolled.map(y => y.value)))
    return rolled.splice(lowest, 1)
  }).flat()
  // The critical adds the most the weapon's own dice could show, not a stance's extra die (p.50).
  const extra = critical ? parsed.dice.reduce((n, { count, sides }) => n + count * sides, 0) : 0
  return {
    rolled,
    flat: parsed.flat,
    ...(dropped.length ? { dropped } : {}),
    critical: extra,
    total: rolled.reduce((n, x) => n + x.value, 0) + parsed.flat + extra
  }
}

/** Dice another feature adds to a roll: Slayer Dice, Wolf Form's d10. */
export type Extra = { name: string; count: number; sides: number }

/** Rolls the extra dice: each as it fell, their sum, and a line for each set. */
export function throwExtras(extras: Extra[], { ones }: DamageStyle = {}) {
  const rolled: Damage['rolled'] = []
  const lines: string[] = []
  for (const x of extras) {
    const values = Array.from({ length: x.count }, () => {
      const n = roll(`1d${x.sides}`).total
      return ones && n === 1 ? x.sides : n
    })
    rolled.push(...values.map(value => ({ sides: x.sides, value })))
    lines.push(`${x.name} ${x.count > 1 ? x.count : ''}d${x.sides}: +${values.join(' +')}`)
  }
  return { rolled, lines, total: rolled.reduce((n, x) => n + x.value, 0) }
}
