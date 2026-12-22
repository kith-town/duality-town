/** What the bot reads off a sheet: a named Experience, and the Hit Points damage marks. */
import type { Derived, Play } from '../../web/src/builder/character'
import type { SheetWeapon } from '../../web/src/builder/stats'

/** The character's Experiences, as autocomplete lists them. */
export function experiencesOf(d: Derived) {
  return d.experiences.filter(e => e.name.trim())
}

/** The Experience a player named, by its place or its words. */
export function experienceOf(d: Derived, pick: string) {
  const list = experiencesOf(d)
  const want = pick.trim().toLowerCase()
  return list.find(e => String(e.index) === pick) ?? list.find(e => e.name.toLowerCase() === want)
}

/** How many Hit Points damage marks (SRD 2.0 p.50), and whether an Armor Slot took one off (p.72). */
export function damageMarks(
  amount: number,
  d: Pick<Derived, 'major' | 'severe'>,
  armor: boolean
): { hp: number; severity: string; armorUsed: boolean } {
  const severity = amount <= 0 ? 0 : amount >= d.severe.value ? 3 : amount >= d.major.value ? 2 : 1
  const armorUsed = armor && severity > 0
  const hp = armorUsed ? severity - 1 : severity
  return { hp, severity: ['No', 'Minor', 'Major', 'Severe'][severity] ?? 'No', armorUsed }
}

/** What marking the last Stress or Hit Point means (SRD 2.0 p.50), when these marks do. */
export function lastMarks(
  was: Pick<Play, 'hp' | 'stress'>,
  now: Partial<Play>,
  d: Pick<Derived, 'hp' | 'stress'>
): string[] {
  const { hp = was.hp, stress = was.stress } = now
  return [
    ...(stress > was.stress && stress >= d.stress.value
      ? ['That was the last Stress: Vulnerable until a Stress is cleared']
      : []),
    ...(d.hp && hp > was.hp && hp >= d.hp.value
      ? ['That was the last Hit Point: they fall and make a death move']
      : [])
  ]
}

/** The kind of damage a weapon deals, as short as its roll has room for. */
export const kindOf = (w: SheetWeapon, training: number) =>
  w.magic
    ? `phy (${training} less if you deal magic)`
    : w.type.replace('physical', 'phy').replace('magic', 'mag')
