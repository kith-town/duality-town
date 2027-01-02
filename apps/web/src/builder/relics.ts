/** The lasting trait bonuses in the bag: the relics, and a homebrew item whose note gives one. */
import { type Character, TRAITS, type Trait } from './character'

/** The relic that gives a lasting +1 to each trait (SRD p.76). */
export const TRAIT_RELICS: Record<Trait, string> = {
  agility: 'Stride Relic',
  strength: 'Bolster Relic',
  finesse: 'Control Relic',
  instinct: 'Attune Relic',
  presence: 'Charm Relic',
  knowledge: 'Enlighten Relic'
}

/**
 * Lasting trait bonuses from what the character carries: one trait relic,
 * matched by name ("You can only carry one relic", SRD p.76), and any other
 * item whose note is a lasting bonus in the SRD's own words, such as
 * "You gain a +1 bonus to your Knowledge." (a GM's homebrew item).
 */
export function itemBonuses(
  c: Pick<Character, 'play'>
): { trait: Trait; name: string; value: number }[] {
  const simple = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
  const out: { trait: Trait; name: string; value: number }[] = []
  let relic = false
  for (const item of c.play?.inventory ?? []) {
    const name = simple(item.name)
    const t = TRAITS.find(x => name === simple(TRAIT_RELICS[x]))
    if (t) {
      if (!relic) out.push({ trait: t, name: TRAIT_RELICS[t], value: 1 })
      relic = true
      continue
    }
    const m =
      /^you gain a \+(\d) bonus to your (agility|strength|finesse|instinct|presence|knowledge)\.?$/i.exec(
        (item.note ?? '').trim()
      )
    if (m)
      out.push({
        trait: (m[2] as string).toLowerCase() as Trait,
        name: item.name,
        value: Number(m[1])
      })
  }
  return out
}
