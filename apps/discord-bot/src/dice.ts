/**
 * Any other roll, in dice notation (`2d8+3`, `4d6L`): damage, a d20, a pool.
 * Rolled by @randsum/roller, with a cap so one command cannot ask for a million dice.
 */
import { type DiceNotation, isDiceNotation, type RollerRollResult, roll } from '@randsum/roller'
import { ACCENT, type Block, type Card, die, ROLL_FOOTER, signed, title } from './components'

export const MAX_DICE = 100
export const MAX_SIDES = 1000
export const NOTATION_MAX = 40

/**
 * What was rolled. `notation`, `total` and `rolls` (the dice kept) travel in a
 * button's custom id; `dropped` and `steps` only show on the first reply.
 */
export type DiceResult = {
  notation: string
  total: number
  rolls: number[][]
  /** Dice a modifier threw away, per group (`4d6L` drops the lowest). */
  dropped?: number[][]
  /** RANDSUM's own words for the notation: "Roll 4 6-sided dice", "Drop lowest". */
  steps?: string[]
}

/** Why the notation can't be rolled, or null when it can. */
export function notationProblem(notation: string): string | null {
  if (notation.length > NOTATION_MAX) return `Keep it under ${NOTATION_MAX} characters.`
  if (!isDiceNotation(notation)) return 'That isn’t dice notation. Try `2d8+3` or `1d20`.'
  for (const m of notation.matchAll(/(\d*)[dD](\d+)/g)) {
    if (Number(m[1] || 1) > MAX_DICE) return `At most ${MAX_DICE} dice in a group.`
    if (Number(m[2]) > MAX_SIDES) return `At most ${MAX_SIDES} sides on a die.`
  }
  return null
}

export function rollDice(notation: string): DiceResult | null {
  if (notationProblem(notation) || !isDiceNotation(notation)) return null
  const r = rollOrNull(notation)
  if (!r) return null
  return {
    notation,
    total: r.total,
    rolls: r.rolls.map((x) => x.rolls),
    dropped: r.rolls.map((x) => x.modifierLogs.flatMap((l) => l.removed)),
    steps: r.rolls.flatMap((x) => x.description),
  }
}

/** RANDSUM throws on notation it can't roll; here that is no roll at all. */
function rollOrNull(notation: DiceNotation): RollerRollResult | null {
  try {
    return roll(notation)
  } catch {
    return null
  }
}

const CHIPS_MAX = 60

/** Each group's dice as chips, dropped ones struck through, with any flat modifier: `` `4` `6` +3 ``. */
function diceLine(r: DiceResult): string {
  const groups = r.rolls.map((kept, i) => {
    const chips = [
      ...kept.map((n) => die(n)),
      ...(r.dropped?.[i] ?? []).map((n) => `~~${die(n)}~~`),
    ]
    return chips.length > CHIPS_MAX
      ? `${chips.slice(0, CHIPS_MAX).join(' ')} … ${chips.length - CHIPS_MAX} more`
      : chips.join(' ')
  })
  const sum = r.rolls.flat().reduce((a, b) => a + b, 0)
  const flat = r.total - sum
  return `${groups.join('  +  ')}${flat ? ` ${signed(flat)}` : ''} → **${r.total}**`
}

export function diceCard(r: DiceResult, who: string | null, buttons: Block[] = []): Card {
  return {
    accent: ACCENT.plum,
    blocks: [
      { kind: 'text', content: title(String(r.total), [who, r.notation]) },
      { kind: 'separator' },
      {
        kind: 'text',
        content: [diceLine(r), ...(r.steps?.length ? [`-# ${r.steps.join(' · ')}`] : [])].join(
          '\n',
        ),
      },
      ...buttons,
      ROLL_FOOTER,
    ],
  }
}
