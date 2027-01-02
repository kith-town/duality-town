import type { Gift } from './party'
import type { Duality } from './rolls'

/**
 * After a roll, the allies' features that can still change it (SRD 2.0): on
 * Fear, Hallowed Aura; after any action roll, Luckbender, Reassurance and
 * Adjust Reality; if it fails, Witch's Charm and Support Tank, whose words say
 * so: the tray does not know the Difficulty.
 */
export function helpersFor(gifts: Gift[], r: Pick<Duality, 'outcome'>, reaction: boolean): Gift[] {
  if (r.outcome === 'critical') return []
  const out: Gift[] = []
  for (const g of gifts) {
    const anyRoll = g.rule.name === 'Adjust Reality' || g.rule.name === 'Support Tank'
    if (reaction && !anyRoll) continue
    if (g.rule.moment === 'fear' && r.outcome === 'fear') out.push(g)
    if (g.rule.moment === 'roll') out.push(g)
    if (g.rule.moment === 'fail') out.push(g)
  }
  return out
}
