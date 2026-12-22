/**
 * Weapons and armor the table made up, kept on the character that has them. They are the SRD's
 * shape, so the sheet reads them as it reads its own: a feature's "+1 to Evasion" counts.
 */
import { merge3 } from '../lib/merge3'
import { type Character, levelOf, tierOf, UNARMED } from './character'
import { type Armor, find, type Weapon } from './data'
import { handsFull, setPrimary } from './hands'

export type OwnWeapon = Omit<Weapon, 'source'>
export type OwnArmor = Omit<Armor, 'source'>
export type Homebrew = { weapons: OwnWeapon[]; armor: OwnArmor[] }

export const RANGES = ['Melee', 'Very Close', 'Close', 'Far', 'Very Far'] as const
export const WEAPON_TRAITS = [
  'agility',
  'strength',
  'finesse',
  'instinct',
  'presence',
  'knowledge',
  'spellcast'
] as const
export const DAMAGE_TYPES = ['physical', 'magic', 'physical or magic'] as const
export const HANDS = ['One-Handed', 'Two-Handed'] as const
/** A weapon's dice before Proficiency: one die, or two of a kind or not, and a flat bonus. */
export const DAMAGE_DICE = /^d(4|6|8|10|12|20)(\+d(4|6|8|10|12|20))?([+−]\d{1,2})?$/
/** Damage as a player types it ("1D8 - 1"), written the SRD's way ("d8−1"). */
export const writtenDice = (text: string) =>
  text
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/(^|\+)1d/g, '$1d')
    .replace(/[-–]/g, '−')
/** How many of each a player can add. */
export const MAX_OWN = 10
/** How many a file may hold: several devices' additions can meet above what one may add. */
export const OWN_HELD = 100
export const MAX_NAME = 80
export const MAX_FEATURE = 400

/** Marks a slug as the character's own gear: no SRD slug has a colon. */
const OWN = 'own:'
export const ownSlug = (id: string) => `${OWN}${id}`
export const isOwn = (slug: string | null | undefined) => !!slug?.startsWith(OWN)

type Holder = Pick<Character, 'homebrew'>
const source = { book: 'Homebrew', page: 0 }

export const homebrewOf = (c: Holder): Homebrew => ({
  weapons: c.homebrew?.weapons ?? [],
  armor: c.homebrew?.armor ?? []
})

export const ownWeapons = (c: Holder) =>
  homebrewOf(c).weapons.map(w => ({ ...w, source }) as Weapon)
export const ownArmor = (c: Holder) => homebrewOf(c).armor.map(a => ({ ...a, source }) as Armor)

/** A weapon by its slug: the SRD's, or this character's own. */
export function weaponOf(c: Holder, slug: string | null): Weapon | undefined {
  return isOwn(slug) ? ownWeapons(c).find(w => w.slug === slug) : find.weapon(slug)
}
/** Armor by its slug: the SRD's, or this character's own. */
export function armorOf(c: Holder, slug: string | null): Armor | undefined {
  return isOwn(slug) ? ownArmor(c).find(a => a.slug === slug) : find.armor(slug)
}

/** The rules page of a weapon or armor. The table's own has none. */
export const gearPath = (kind: 'weapons' | 'armor', slug: string | null | undefined) =>
  slug && !isOwn(slug) ? `/${kind}/${slug}/` : undefined

/** The character with the gear neither held nor worn. */
const unhand = (c: Character, slug: string): Character => ({
  ...c,
  primary: c.primary === slug ? null : c.primary,
  secondary: c.secondary === slug ? null : c.secondary,
  armor: c.armor === slug ? null : c.armor
})

/** Add gear, or put its new version in place. */
export function keepOwn(c: Character, kind: keyof Homebrew, gear: OwnWeapon | OwnArmor): Character {
  const own = homebrewOf(c)
  const list = own[kind] as (OwnWeapon | OwnArmor)[]
  const next = list.some(x => x.slug === gear.slug)
    ? list.map(x => (x.slug === gear.slug ? gear : x))
    : [...list, gear]
  const was = list.find(x => x.slug === gear.slug)
  const kept = settleOwn({ ...c, homebrew: { ...own, [kind]: next } as Homebrew })
  // Raised above the character's tier, it can no longer be used.
  if (was && gear.tier > was.tier && gear.tier > tierOf(levelOf(c))) return unhand(kept, gear.slug)
  // One in hand that now takes both leaves none for a secondary, as when it is picked.
  const burden = was && 'burden' in was ? was.burden : undefined
  return kept.primary === gear.slug && 'burden' in gear && gear.burden !== burden
    ? setPrimary(kept, gear.slug)
    : kept
}

/** Save gear from the form. What the player just wrote is what they mean to use, if they can yet. */
export function saveOwn(c: Character, kind: keyof Homebrew, gear: OwnWeapon | OwnArmor): Character {
  const fresh = !homebrewOf(c)[kind].some(x => x.slug === gear.slug)
  const kept = keepOwn(c, kind, gear)
  if (!fresh || gear.tier > tierOf(levelOf(c))) return kept
  if (!('slot' in gear)) return { ...kept, armor: gear.slug }
  if (gear.slot === 'primary') return setPrimary(kept, gear.slug)
  // A Brawler's Strike is fought with no weapon at all.
  return handsFull(kept) || kept.primary === UNARMED ? kept : { ...kept, secondary: gear.slug }
}

/** What a change to homebrew took out of the character's hands or off their back, or put there instead. */
export function putAway(before: Character, after: Character): string | null {
  if (before.secondary && !after.secondary && handsFull(after))
    return `${weaponOf(before, before.secondary)?.name} put away: your primary now takes both hands.`
  const off = [
    !after.primary && weaponOf(before, before.primary)?.name,
    !after.secondary && weaponOf(before, before.secondary)?.name,
    !after.armor && armorOf(before, before.armor)?.name
  ].filter(Boolean)
  if (off.length) return `${off.join(' and ')} no longer equipped.`
  const on = [
    after.primary !== before.primary &&
      before.primary && [weaponOf(after, after.primary), weaponOf(before, before.primary)],
    after.secondary !== before.secondary &&
      before.secondary && [weaponOf(after, after.secondary), weaponOf(before, before.secondary)],
    after.armor !== before.armor &&
      before.armor && [armorOf(after, after.armor), armorOf(before, before.armor)]
  ].find(x => !!x)
  if (!on) return null
  return on[1] ? `Equipped ${on[0]?.name} in place of ${on[1].name}.` : `Equipped ${on[0]?.name}.`
}

/** Delete gear, from the character's hands and bag too. */
export function dropOwn(c: Character, slug: string): Character {
  const own = homebrewOf(c)
  const unless = (s: string | null) => (s === slug ? null : s)
  return {
    ...c,
    homebrew: {
      weapons: own.weapons.filter(w => w.slug !== slug),
      armor: own.armor.filter(a => a.slug !== slug)
    },
    primary: unless(c.primary),
    secondary: unless(c.secondary),
    armor: unless(c.armor),
    ...(c.carried ? { carried: c.carried.filter(s => s !== slug) } : {})
  }
}

/**
 * After an edit, or two devices' changes: no homebrew in use that is gone or
 * in the wrong hand.
 */
export function settleOwn(c: Character): Character {
  if (!c.homebrew) return c
  const held = (s: string | null, slot: OwnWeapon['slot']) =>
    isOwn(s) && weaponOf(c, s)?.slot !== slot ? null : s
  return {
    ...c,
    primary: held(c.primary, 'primary'),
    secondary: held(c.secondary, 'secondary'),
    armor: isOwn(c.armor) && !armorOf(c, c.armor) ? null : c.armor,
    ...(c.carried ? { carried: c.carried.filter(s => !isOwn(s) || !!weaponOf(c, s)) } : {})
  }
}

/** Homebrew with one change undone, and whatever else has reached the character since kept. */
export function ownBack(
  now: Character,
  undo: Partial<Character> | undefined,
  made: Character | undefined
): Pick<Character, 'homebrew'> {
  return undo?.homebrew
    ? { homebrew: merge3(homebrewOf(made ?? now), undo.homebrew, homebrewOf(now)) }
    : {}
}

/** Two devices' edits of one weapon or armor: the later one whole, as its numbers go together. */
export function mergeOwn(base: Character, later: Character, earlier: Character, c: Character) {
  if (!c.homebrew) return c
  const one = <T extends OwnWeapon | OwnArmor>(list: (x: Homebrew) => T[]) =>
    list(homebrewOf(c)).map(x => {
      const [b, l, e] = [base, later, earlier].map(y =>
        list(homebrewOf(y)).find(z => z.slug === x.slug)
      )
      return (l && JSON.stringify(l) !== JSON.stringify(b) ? l : (e ?? l)) ?? x
    })
  return settleOwn({ ...c, homebrew: { weapons: one(x => x.weapons), armor: one(x => x.armor) } })
}
