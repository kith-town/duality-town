/**
 * The dice a domain card's text asks for, worked out with the character's own
 * numbers: "d10+2 magic damage using your Proficiency" is 3d10+2 at Proficiency 3.
 * A count the text ties to play (Hope spent, tokens) is left for the player to say.
 */
import type { Derived } from './character'

export type CardDice = {
  count: number
  sides: number
  flat: number
  /** Shown after the total: "magic", "physical", "Stress"; empty when the text leaves it open. */
  type: string
  damage: boolean
  /** The card reads each die, not their sum: the highest is the result. */
  high?: boolean
  /** The feature counts the dice that show this or more. */
  over?: number
  /** The character's own bonus to damage rolls, added once however many dice. */
  bonus?: number
  /** Dice a card adds to damage rolled elsewhere, not a damage roll of its own. */
  adds?: boolean
  /** As many dice as the Proficiency: the Honed stance adds one more. */
  proficient?: boolean
  /** What the player counts the dice by: "Hope spent". */
  per?: string
}

/** The character's numbers a card's dice can be tied to. */
export type DiceContext = {
  proficiency: number
  level: number
  spellcast: number
  /** Added to every damage roll: Gifted, Shadow-Touched, the Favored stance. */
  damage?: number
  /** Added to physical damage only: Combat Training. */
  physical?: number
}

export const diceContext = (d: Derived): DiceContext => ({
  proficiency: d.proficiency,
  level: d.level,
  // Gifted adds to rolls, not to the trait itself. A multiclass has two Spellcast traits: a roll starts from the better one.
  spellcast: Math.max(0, ...d.spellcastTraits.map(t => d.traits[t]?.value ?? 0)) - d.rollBonus,
  damage:
    d.rollBonus +
    d.shadowBonus +
    (d.stance?.damage ?? 0) +
    d.picked.damage.reduce((n, p) => n + p.value, 0),
  physical: d.trainingBonus
})

const DICE = /\*\*(?:extra )?(\d*)d(\d+)(s?)(?:\s*([+\-−–])\s*(\d+))?\*\*/g

export function cardDice(text: string, x: DiceContext): CardDice[] {
  const plain = text.replace(/\*\*\*/g, '')
  const out: CardDice[] = []
  for (const m of plain.matchAll(DICE)) {
    const start = Math.max(plain.lastIndexOf('.', m.index), plain.lastIndexOf('\n', m.index)) + 1
    const end = m.index + m[0].length
    const stop = plain.slice(end).search(/[.\n]/)
    const before = plain.slice(start, m.index)
    const after = plain.slice(end, stop < 0 ? undefined : end + stop).replace(/\*/g, '')
    // Dice the card holds, or that stand in for the Hope Die, are not rolled on their own.
    if (/as your Hope Die|on this card/i.test(after) || /hold a number of $/i.test(before)) continue

    // Power Through Pain: its tokens are spent on the attack's own damage (`classPools.ts`).
    if (/^ damage bonus on the attack/i.test(after)) continue
    // "The damage die is a d10 instead": the dice before it, in another size.
    const last = out.at(-1)
    if (last && /damage die is an? $/i.test(before) && /^ instead/i.test(after)) {
      out.push({ ...last, sides: Number(m[2]) })
      continue
    }
    const rest = plain.slice(end).split('\n')[0] ?? ''
    const high = !!m[3] && /highest result|if any roll/i.test(rest)
    const tied: Record<string, number> = {
      proficiency: x.proficiency,
      'spellcast trait': x.spellcast,
      level: x.level
    }
    const using = after.match(/using your (Proficiency|Spellcast trait)/i)?.[1]?.toLowerCase()
    const equal = m[3]
      ? after.match(/^ equal to (?:your |the )?(?:number of )?(.+?)(?= and |,|$)/i)?.[1]
      : undefined
    /** "Mark any number of Stress to roll that many d6s": counted by "Stress marked". */
    const paid = before
      .replace(/\*/g, '')
      .match(/(spend|mark) any number of (?:your )?(Hope|Stress|tokens)/i)
    const payment = paid && `${paid[2]} ${paid[1]?.toLowerCase() === 'mark' ? 'marked' : 'spent'}`
    const each = after.match(/for each (.+?)(?= to |,|$)/i)?.[1]
    const known = using ?? equal?.toLowerCase()
    const times = known !== undefined ? tied[known] : undefined
    // At +0 or lower a Spellcast trait gives no dice at all.
    if (times !== undefined && times < 1) continue
    // "Using the number of Hit Points you have marked instead of your Proficiency" (Ichor Wave).
    const marked = after.match(/using the number of (.+?) you have marked/i)?.[1]
    const counted = each ?? (marked && `${marked} marked`)
    const open =
      times === undefined && (counted ?? (m[3] ? (equal ?? payment ?? 'Dice') : undefined))
    const kind =
      after.match(/(magic|physical) damage/i)?.[1] ?? before.match(/(magic|physical) damage/i)?.[1]
    const gives = after.match(/^\s*(Stress|Hit Points?)/i)?.[1]
    // Dice rolled to weather a hit are not damage dealt.
    const guards = /reduce|when you (?:would )?take/i.test(before + after)
    const damage = !gives && !guards && /damage/i.test(before + after)
    const flat = m[5] ? Number(m[5]) * (m[4] === '+' ? 1 : -1) : 0
    // Dice added to a roll made elsewhere leave the bonus to it; a summoned thing has none.
    const summoned = /summon [^.]*\b(creature|spirit|fiends)\b/i.test(plain.slice(0, m.index))
    const own =
      damage &&
      !summoned &&
      !/\b(add|extra)\b|their attacks/i.test(before + m[0]) &&
      !/^ bonus/i.test(after)
    const physical = kind?.toLowerCase() === 'physical'
    const bonus = own ? (x.damage ?? 0) + (physical ? (x.physical ?? 0) : 0) : 0
    const one: CardDice = {
      count: Number(m[1] || 1) * (times ?? 1),
      sides: Number(m[2]),
      flat,
      type: gives ?? (damage && kind ? kind.toLowerCase() : ''),
      damage,
      ...(times !== undefined && known === 'proficiency' ? { proficient: true } : {}),
      ...(high ? { high } : {}),
      ...(bonus ? { bonus } : {}),
      ...(damage && !own ? { adds: true } : {}),
      ...(open ? { per: open.charAt(0).toUpperCase() + open.slice(1) } : {})
    }
    const key = JSON.stringify(one)
    if (!out.some(o => JSON.stringify(o) === key)) out.push(one)
  }
  return out
}

/** A card's dice at one more Proficiency, where they count it. */
export const oneMoreDie = (dice: CardDice[], proficiency: number): CardDice[] =>
  dice.map(x => (x.proficient ? { ...x, count: x.count + x.count / proficiency } : x))

/** The card's own damage dice with more added to the character's bonus. */
export const plusDamage = (dice: CardDice[], n: number): CardDice[] =>
  n ? dice.map(x => (x.damage && !x.adds ? { ...x, bonus: (x.bonus ?? 0) + n } : x)) : dice

/** The dice as notation, `n` of whatever the player counts them by. */
export function notationOf(d: CardDice, n = 1): string {
  const by = d.per ? Math.max(1, n) : 1
  const flat = d.flat * by + (d.bonus ?? 0)
  return `${d.count * by}d${d.sides}${flat ? `${flat > 0 ? '+' : '−'}${Math.abs(flat)}` : ''}`
}
