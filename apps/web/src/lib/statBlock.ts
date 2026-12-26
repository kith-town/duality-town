/** What a stat block's attack and thresholds are drawn from: on its page (Astro) and in a campaign (React). */
import type { Figure } from './entry'
import { cap } from './words'

type Damage = { range: string; damage: string; damageType: string }

const damageOf = ({ damage, damageType }: Damage, direct = false): Figure => ({
  name: cap(`${direct ? 'direct ' : ''}${damageType} damage`),
  value: damage
})

/** An adversary's standard attack, after its name. */
export const attackFigures = (
  a: Damage & { modifier: string | number; direct?: boolean | undefined }
): Figure[] => [
  { name: 'To hit', value: a.modifier },
  damageOf(a, a.direct),
  { name: 'Range', value: a.range }
]

export const beastAttackFigures = (a: Damage & { trait: string }): Figure[] => [
  { name: 'Trait', value: cap(a.trait) },
  damageOf(a),
  { name: 'Range', value: a.range }
]

type Thresholds = { major: number | null; severe: number | null }

/** Its bands of damage, each up to the number that ends it: one alone is no thresholds. */
export const bandsOf = ({ major, severe }: Thresholds) => {
  const bands = [
    { name: 'Minor', marks: '1 HP', to: major ?? severe },
    ...(major === null ? [] : [{ name: 'Major', marks: '2 HP', to: severe }]),
    ...(severe === null ? [] : [{ name: 'Severe', marks: '3 HP', to: null }])
  ]
  return bands.length > 1 ? bands : []
}

/** The same in words, for a reader that sees no rail. */
export const bandsSaid = ({ major, severe }: Thresholds): string =>
  `Damage thresholds: ${[major !== null && `Major ${major}`, severe !== null && `Severe ${severe}`]
    .filter(Boolean)
    .join(', ')}`
