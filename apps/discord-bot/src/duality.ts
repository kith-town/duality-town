/**
 * The Duality Dice (SRD 2.0 p.47-48): a Hope d12 and a Fear d12, summed with
 * modifiers. Matching dice are a Critical Success; otherwise the higher die names
 * the roll "with Hope" or "with Fear". Advantage adds a d6, disadvantage
 * subtracts one, and they cancel (p.49). Rolled by @randsum/daggerheart.
 */
import { roll } from '@randsum/daggerheart'
import { ACCENT, type Block, type Card, ROLL_ATTRIBUTION } from './components'

export type Advantage = 'advantage' | 'disadvantage' | null

/** What was asked for: enough to roll again. */
export type DualityRequest = {
  modifier: number
  advantage: Advantage
  difficulty: number | null
}

/** What was rolled: enough to show the same roll again, anywhere. */
export type DualityResult = DualityRequest & {
  hope: number
  fear: number
  /** The advantage die, signed: negative for disadvantage, 0 for none. */
  die: number
}

export function rollDuality(req: DualityRequest): DualityResult {
  const r = roll({
    modifier: req.modifier,
    ...(req.advantage
      ? { rollingWith: req.advantage === 'advantage' ? 'Advantage' : 'Disadvantage' }
      : {}),
  })
  const d = (r as unknown as { details: Details }).details
  return { ...req, hope: d.hope.roll, fear: d.fear.roll, die: d.advantage?.roll ?? 0 }
}

type Details = {
  hope: { roll: number }
  fear: { roll: number }
  advantage?: { roll: number }
}

export type Outcome = 'critical' | 'hope' | 'fear'

export function outcomeOf(r: Pick<DualityResult, 'hope' | 'fear'>): Outcome {
  if (r.hope === r.fear) return 'critical'
  return r.hope > r.fear ? 'hope' : 'fear'
}

export function totalOf(r: DualityResult): number {
  return r.hope + r.fear + r.die + r.modifier
}

const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`)

/** The headline, as the SRD has a player announce it (p.48): "13 with Fear", "Critical Success!". */
export function headline(r: DualityResult): string {
  const total = totalOf(r)
  const outcome = outcomeOf(r)
  if (outcome === 'critical') return `${total} · Critical Success!`
  const name = outcome === 'hope' ? 'Hope' : 'Fear'
  if (r.difficulty === null) return `${total} with ${name}`
  return `${total >= r.difficulty ? 'Success' : 'Failure'} with ${name}`
}

/** What happens next (p.47), in a line. */
export function consequence(r: DualityResult): string {
  const outcome = outcomeOf(r)
  if (outcome === 'critical')
    return 'Automatic success with a bonus: gain a Hope and clear a Stress.'
  const success = r.difficulty === null ? null : totalOf(r) >= r.difficulty
  if (outcome === 'hope')
    return success === false
      ? 'Fail with a minor consequence and gain a Hope. The spotlight swings to the GM.'
      : success
        ? 'Succeed and gain a Hope. The spotlight stays with the players.'
        : 'Gain a Hope.'
  return success === false
    ? 'Fail with a major consequence. The GM gains a Fear and takes the spotlight.'
    : success
      ? 'Succeed with a cost or complication. The GM gains a Fear and takes the spotlight.'
      : 'The GM gains a Fear.'
}

/** The dice, one by one: `Hope 9 · Fear 6 · Advantage +4 · Modifier +2 = 21 vs 15`. */
export function breakdown(r: DualityResult): string {
  const parts = [`Hope **${r.hope}**`, `Fear **${r.fear}**`]
  if (r.advantage === 'advantage') parts.push(`Advantage ${signed(r.die)}`)
  if (r.advantage === 'disadvantage') parts.push(`Disadvantage ${signed(r.die)}`)
  if (r.modifier !== 0) parts.push(`Modifier ${signed(r.modifier)}`)
  const total = `= **${totalOf(r)}**`
  return `${parts.join(' · ')} ${total}${r.difficulty === null ? '' : ` vs Difficulty ${r.difficulty}`}`
}

export function accentOf(r: DualityResult): number {
  return outcomeOf(r) === 'fear' ? ACCENT.fear : ACCENT.hope
}

/** The roll as a card; `who` names the roller, `buttons` go beneath. */
export function dualityCard(r: DualityResult, who: string | null, buttons: Block[] = []): Card {
  return {
    accent: accentOf(r),
    blocks: [
      { kind: 'text', content: `-# DUALITY ROLL${who ? ` · ${who.toUpperCase()}` : ''}` },
      {
        kind: 'text',
        content: `## ${headline(r)}\n${breakdown(r)}\n-# ${consequence(r)}\n${ROLL_ATTRIBUTION}`,
      },
      ...buttons,
    ],
  }
}
