import type { Gift } from './party'
import type { Duality } from './rolls'

/**
 * After a roll, the allies' features that can still change it (SRD 2.0): on
 * Fear, Hallowed Aura; after any action roll, Luckbender, Reassurance and
 * Adjust Reality; if it fails, Witch's Charm and Support Tank. The tray does
 * not know the Difficulty, so a failure's helpers say "If it fails".
 */
export function helpersFor(
  gifts: Gift[],
  r: Pick<Duality, 'outcome'>,
  reaction: boolean
): { gift: Gift; when: string }[] {
  if (r.outcome === 'critical') return []
  const out: { gift: Gift; when: string }[] = []
  for (const g of gifts) {
    const anyRoll = g.rule.name === 'Adjust Reality' || g.rule.name === 'Support Tank'
    if (reaction && !anyRoll) continue
    if (g.rule.moment === 'fear' && r.outcome === 'fear') out.push({ gift: g, when: g.rule.gives })
    if (g.rule.moment === 'roll') out.push({ gift: g, when: g.rule.gives })
    if (g.rule.moment === 'fail') out.push({ gift: g, when: `If it fails: ${g.rule.gives}` })
  }
  return out
}
