/**
 * The party as the campaign sees it. A member linked to a Builder character in
 * this browser takes its name, level and defences from that sheet, live.
 */
import { type Character, derive } from '../builder/character'
import type { Campaign, PartyMember } from './campaign'
import { tierOf } from './encounter'

export type Pc = {
  member: PartyMember
  name: string
  level: number
  line: string
  character?: Character
  evasion?: number
  hp?: { value: number; max: number }
  stress?: { value: number; max: number }
  hope?: number
  armor?: { value: number; max: number }
  conditions?: string[]
  major?: number
  severe?: number
}

/**
 * A member as the campaign shows them. `seats` holds the characters players
 * brought to the live table, by account (`src/table/`).
 */
export function resolve(
  m: PartyMember,
  characters: Character[],
  seats?: ReadonlyMap<string, Character>
): Pc {
  const c = m.seat
    ? seats?.get(m.seat)
    : m.characterId
      ? characters.find(x => x.id === m.characterId)
      : undefined
  if (!c) return { member: m, name: m.name || 'Unnamed', level: m.level, line: `Level ${m.level}` }
  const d = derive(c)
  return {
    member: m,
    name: c.name || m.name || 'Unnamed',
    level: d.level,
    line: [`Level ${d.level}`, d.cls?.name, d.subclass?.name].filter(Boolean).join(' · '),
    character: c,
    evasion: d.evasion?.value,
    hp: d.hp ? { value: c.play.hp, max: d.hp.value } : undefined,
    stress: { value: c.play.stress, max: d.stress.value },
    hope: c.play.hope,
    armor: { value: c.play.armor, max: d.armorScore.value },
    // The last Stress makes a character Vulnerable, whether or not it was marked (SRD 2.0 p.50).
    conditions:
      c.play.stress >= d.stress.value && !c.play.conditions.includes('Vulnerable')
        ? [...c.play.conditions, 'Vulnerable']
        : c.play.conditions,
    major: d.major.value,
    severe: d.severe.value
  }
}

/** The party's level: the rounded average of its members, or the campaign's own setting. */
export function partyLevel(c: Campaign, pcs: Pc[]): number {
  if (!pcs.length) return c.partyLevel
  return Math.round(pcs.reduce((n, p) => n + p.level, 0) / pcs.length)
}

export const partyTier = (c: Campaign, pcs: Pc[]) => tierOf(partyLevel(c, pcs))
