/**
 * Any other roll, in dice notation (`2d8+3`, `4d6L`): damage, a d20, a pool.
 * Rolled through the SRD.town kit (`@srdtown/bot`'s `rollNotation`, on
 * @randsum/roller), held to its caps so one command cannot ask for a million dice.
 */
import { rollNotation } from '@srdtown/bot'
import { ACCENT, type Block, type Card, die, ROLL_FOOTER, signed, title } from './components'

/**
 * What was rolled. `notation`, `total` and `rolls` (the dice kept) travel in a
 * button's custom id; `dropped` and `steps` only show on the first reply.
 */
export type DiceResult = {
  notation: string
  total: number
  rolls: number[][]
  /** Dice a drop or keep threw away, per group (`4d6L` drops the lowest). */
  dropped?: number[][]
  /** RANDSUM's own words for the notation: "Roll 4 6-sided dice", "Drop lowest". */
  steps?: string[]
}

/** The roll, or why it can't be rolled, in words a player can act on. */
export function rollDice(notation: string): DiceResult | { problem: string } {
  const r = rollNotation(notation)
  return 'problem' in r ? { problem: r.problem } : { ...r }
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
