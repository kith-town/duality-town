/**
 * Any other roll, in dice notation (`2d8+3`, `4d6L`): damage, a d20, a pool.
 * Rolled by @randsum/roller, with a cap so one command cannot ask for a million dice.
 */
import { isDiceNotation, roll } from '@randsum/roller'
import { ACCENT, type Block, type Card, ROLL_ATTRIBUTION } from './components'

export const MAX_DICE = 100
export const MAX_SIDES = 1000
export const NOTATION_MAX = 40

export type DiceResult = { notation: string; total: number; rolls: number[][] }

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
  const r = roll(notation)
  if (r.error) return null
  return { notation, total: r.total, rolls: r.rolls.map((x) => x.rolls) }
}

/** `[3, 5] + [6]`: each group's dice, cut short if there are many. */
function diceLine(rolls: number[][]): string {
  const line = rolls.map((g) => `[${g.join(', ')}]`).join(' ')
  return line.length > 600 ? `${line.slice(0, 600)}…` : line
}

export function diceCard(r: DiceResult, who: string | null, buttons: Block[] = []): Card {
  return {
    accent: ACCENT.plum,
    blocks: [
      {
        kind: 'text',
        content: `-# ${r.notation.toUpperCase()}${who ? ` · ${who.toUpperCase()}` : ''}`,
      },
      { kind: 'text', content: `## ${r.total}\n${diceLine(r.rolls)}\n${ROLL_ATTRIBUTION}` },
      ...buttons,
    ],
  }
}
