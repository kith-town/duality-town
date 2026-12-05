/**
 * A player character: what the player chose (the build), what has happened at
 * the table since (play), and everything the SRD derives from the two.
 *
 * Only choices are stored. Evasion, thresholds, slots and the rest are worked
 * out by `derive`, each with the parts it was added up from, so the sheet can
 * show its working. Level 1 only: levelling up is not built yet.
 */
import type { Feature } from 'daggerheart-reference'
import {
  type Armor,
  type Class,
  type Community,
  type DomainCard,
  find,
  type Subclass,
  type Weapon,
} from './data'

export const TRAITS = [
  'agility',
  'strength',
  'finesse',
  'instinct',
  'presence',
  'knowledge',
] as const
export type Trait = (typeof TRAITS)[number]

/** The modifiers a new character assigns, one to each trait (SRD 2.0 p.4). */
export const TRAIT_POOL = [2, 1, 1, 0, 0, -1] as const

export const MAX_HOPE = 6
export const START_HOPE = 2
export const BASE_STRESS = 6
export const MAX_ARMOR_SCORE = 12
export const START_CARDS = 2
export const MAX_LOADOUT = 5

/** `armor` when the character chose to wear none. */
export const UNARMORED = 'unarmored'
/** `primary` when a Brawler fights with no weapon. */
export const UNARMED = 'unarmed'

export type Potion = 'health' | 'stamina'
export const POTIONS: Record<Potion, string> = {
  health: 'Minor Health Potion',
  stamina: 'Minor Stamina Potion',
}

export type Play = {
  hp: number
  stress: number
  armor: number
  hope: number
  gold: { handfuls: number; bags: number; chest: number }
  /** Starting items the character no longer has, by their text. */
  spent: string[]
  /** Items picked up since creation. */
  inventory: string[]
  /** Acquired cards kept out of the loadout. */
  vault: string[]
  notes: string
}

export type Character = {
  id: string
  version: 1
  updatedAt: number
  name: string
  pronouns: string
  level: 1
  class: string | null
  subclass: string | null
  /** The ancestry the first feature comes from. */
  ancestry: string | null
  /** Mixed Ancestry: the ancestry the second feature comes from. Null means the same one. */
  ancestry2: string | null
  community: string | null
  traits: Record<Trait, number | null>
  primary: string | null
  secondary: string | null
  armor: string | null
  potion: Potion | null
  /** Which of the class's two items, 0 or 1. */
  classItem: number | null
  experiences: [string, string]
  /** Clank's Purposeful Design: the Experience that gets +1. */
  boostedExperience: number | null
  cards: string[]
  background: string[]
  connections: string[]
  play: Play
}

export function newCharacter(id: string): Character {
  return {
    id,
    version: 1,
    updatedAt: Date.now(),
    name: '',
    pronouns: '',
    level: 1,
    class: null,
    subclass: null,
    ancestry: null,
    ancestry2: null,
    community: null,
    traits: {
      agility: null,
      strength: null,
      finesse: null,
      instinct: null,
      presence: null,
      knowledge: null,
    },
    primary: null,
    secondary: null,
    armor: null,
    potion: null,
    classItem: null,
    experiences: ['', ''],
    boostedExperience: null,
    cards: [],
    background: [],
    connections: [],
    play: {
      hp: 0,
      stress: 0,
      armor: 0,
      hope: START_HOPE,
      gold: { handfuls: 1, bags: 0, chest: 0 },
      spent: [],
      inventory: [],
      vault: [],
      notes: '',
    },
  }
}

/* ---- Choices ---- */

/** Picking a class clears what belonged to the old one. */
export function setClass(c: Character, slug: string): Character {
  if (c.class === slug) return c
  return {
    ...c,
    class: slug,
    subclass: null,
    cards: [],
    classItem: null,
    background: [],
    connections: [],
    primary: c.primary === UNARMED ? null : c.primary,
    play: { ...c.play, vault: [] },
  }
}

/**
 * Give a trait a modifier from the pool. If the pool has none of that value
 * left, the trait holding it takes this trait's old value, so a click always lands.
 */
export function setTrait(c: Character, trait: Trait, value: number): Character {
  const traits = { ...c.traits }
  const old = traits[trait]
  if (old === value) {
    traits[trait] = null
    return { ...c, traits }
  }
  const allowed = TRAIT_POOL.filter((v) => v === value).length
  const holders = TRAITS.filter((t) => t !== trait && traits[t] === value)
  if (holders.length >= allowed) {
    const give = holders[holders.length - 1]
    if (give) traits[give] = old
  }
  traits[trait] = value
  return { ...c, traits }
}

/** The pool values not yet assigned, in pool order. */
export function traitsLeft(c: Character): number[] {
  const left: number[] = [...TRAIT_POOL]
  for (const t of TRAITS) {
    const v = c.traits[t]
    const i = v === null ? -1 : left.indexOf(v)
    if (i >= 0) left.splice(i, 1)
  }
  return left
}

/** A two-handed primary leaves no hand for a secondary. */
export function setPrimary(c: Character, slug: string | null): Character {
  const two = find.weapon(slug)?.burden === 'Two-Handed'
  return { ...c, primary: slug, secondary: two || slug === UNARMED ? null : c.secondary }
}

/** Take a level 1 card, or put it back. A third pick replaces the oldest. */
export function toggleCard(c: Character, slug: string): Character {
  if (c.cards.includes(slug)) {
    return {
      ...c,
      cards: c.cards.filter((s) => s !== slug),
      play: { ...c.play, vault: c.play.vault.filter((s) => s !== slug) },
    }
  }
  return { ...c, cards: [...c.cards, slug].slice(-START_CARDS) }
}

/** The two class items, from the SRD's "A or B" line. */
export function classItems(cls: Class | undefined): string[] {
  if (!cls) return []
  const parts = cls.classItems.split(' or ')
  if (parts.length !== 2) return [cls.classItems]
  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1))
}

/* ---- Derived sheet ---- */

export type Part = { label: string; value: number }
export type Stat = { value: number; parts: Part[] }

function stat(parts: Part[], max = Number.POSITIVE_INFINITY): Stat {
  const kept = parts.filter((p, i) => i === 0 || p.value !== 0)
  return { value: Math.min(max, sum(kept)), parts: kept }
}
const sum = (parts: Part[]) => parts.reduce((n, p) => n + p.value, 0)

/** "12 Rogue, +1 Flexible, −1 Heavy" for a tooltip. */
export function explain(s: Stat): string {
  return s.parts
    .map((p, i) => `${i === 0 ? p.value : signed(p.value)} ${p.label}`)
    .join(', ')
    .trim()
}

export function signed(n: number): string {
  return n < 0 ? `−${-n}` : `+${n}`
}

/** "d8+1" at Proficiency 2 is "2d8+1": Proficiency multiplies the dice, not the flat bonus. */
export function damageRoll(dice: string, proficiency: number): string {
  return dice.replace(/(?<!\d)d(\d+)/g, `${proficiency}d$1`)
}

type Target = 'evasion' | 'armor' | 'thresholds' | Trait
const TARGETS: Record<string, Target> = {
  Evasion: 'evasion',
  'Armor Score': 'armor',
  'damage thresholds': 'thresholds',
  Agility: 'agility',
  Strength: 'strength',
  Finesse: 'finesse',
  Instinct: 'instinct',
  Presence: 'presence',
  Knowledge: 'knowledge',
}
const GEAR_MOD =
  /([+−-])(\d+) to (Evasion|Armor Score|damage thresholds|Agility|Strength|Finesse|Instinct|Presence|Knowledge)\b/g

/** The flat bonuses a weapon or armor feature states, such as "+2 to Armor Score; −1 to Evasion". */
export function gearMods(
  feature: { name: string; text: string } | null,
): { target: Target; value: number; label: string }[] {
  if (!feature) return []
  return [...feature.text.matchAll(GEAR_MOD)].flatMap((m) => {
    const target = TARGETS[m[3] ?? '']
    if (!target) return []
    return [{ target, value: (m[1] === '+' ? 1 : -1) * Number(m[2]), label: feature.name }]
  })
}

/**
 * Features that change a number on the sheet for good, by the feature's name.
 * Ancestry features are keyed by name because Mixed Ancestry takes them one at a time.
 */
type Bonus = Partial<Record<'evasion' | 'armor' | 'major' | 'severe' | 'hp' | 'stress', number>>
const ANCESTRY_BONUS: Record<string, Bonus> = {
  Stoneskin: { armor: 1, major: 1, severe: 1 },
  Endurance: { hp: 1 },
  'High Stamina': { stress: 1 },
  Nimble: { evasion: 1 },
}
const SUBCLASS_BONUS: Record<string, { name: string; bonus: Bonus }> = {
  juggernaut: { name: 'Rugged', bonus: { severe: 3 } },
  stalwart: { name: 'Unwavering', bonus: { major: 1, severe: 1 } },
  vengeance: { name: 'At Ease', bonus: { stress: 1 } },
  'school-of-war': { name: 'Battlemage', bonus: { hp: 1 } },
}
/** Bare Bones (Valor 1): base thresholds while unarmored, by tier. */
const BARE_BONES = { major: 9, severe: 19 }

export type SheetWeapon = {
  name: string
  slug: string | null
  trait: string
  range: string
  damage: string
  type: string
  burden: string
  feature: { name: string; text: string } | null
}

export type Derived = {
  cls: Class | undefined
  subclass: Subclass | undefined
  community: Community | undefined
  /** "Elf", or "Elf / Orc" for a Mixed Ancestry. */
  ancestryName: string
  ancestryFeatures: Feature[]
  spellcastTrait: Trait | undefined
  proficiency: number
  traits: Record<Trait, Stat | null>
  evasion: Stat | null
  armorScore: Stat
  hp: Stat | null
  stress: Stat
  major: Stat
  severe: Stat
  primary: SheetWeapon | undefined
  secondary: SheetWeapon | undefined
  armor: Armor | undefined
  unarmored: boolean
  loadout: DomainCard[]
  vault: DomainCard[]
  experiences: { name: string; value: number }[]
  /** Starting inventory from the build, before anything is spent. */
  startingItems: string[]
}

function sheetWeapon(w: Weapon | undefined, proficiency: number): SheetWeapon | undefined {
  if (!w) return undefined
  return {
    name: w.name,
    slug: w.slug,
    trait: w.trait,
    range: w.range,
    damage: damageRoll(w.damage.dice, proficiency),
    type: w.damage.type,
    burden: w.burden,
    feature: w.feature,
  }
}

export function derive(c: Character): Derived {
  const cls = find.class(c.class)
  const subclass = find.subclass(c.subclass)
  const community = find.community(c.community)
  const first = find.ancestry(c.ancestry)
  const second = find.ancestry(c.ancestry2) ?? first
  const ancestryFeatures = [first?.features[0], second?.features[1]].filter(
    (f): f is Feature => !!f,
  )
  const ancestryName =
    first && second && first !== second ? `${first.name} / ${second.name}` : (first?.name ?? '')

  const proficiency = 1
  const level = c.level
  const armor = find.armor(c.armor)
  const unarmored = !armor
  const unarmed = c.primary === UNARMED && cls?.slug === 'brawler'
  const primaryW = find.weapon(c.primary)
  const secondaryW = find.weapon(c.secondary)
  const cards = c.cards.map((s) => find.card(s)).filter((x): x is DomainCard => !!x)
  const loadout = cards.filter((k) => !c.play.vault.includes(k.slug))
  const vault = cards.filter((k) => c.play.vault.includes(k.slug))
  const has = (slug: string) => loadout.some((k) => k.slug === slug)

  const gear = [armor?.feature, primaryW?.feature, secondaryW?.feature].flatMap((f) =>
    gearMods(f ?? null),
  )
  const fromGear = (target: Target): Part[] =>
    gear.filter((m) => m.target === target).map((m) => ({ label: m.label, value: m.value }))

  const bonuses: { label: string; bonus: Bonus }[] = ancestryFeatures.flatMap((f) => {
    const bonus = ANCESTRY_BONUS[f.name]
    return bonus ? [{ label: f.name, bonus }] : []
  })
  const sub = subclass && SUBCLASS_BONUS[subclass.slug]
  if (sub) bonuses.push({ label: sub.name, bonus: sub.bonus })
  const fromBonus = (key: keyof Bonus): Part[] =>
    bonuses.flatMap((b) => (b.bonus[key] ? [{ label: b.label, value: b.bonus[key] }] : []))

  const traits = Object.fromEntries(
    TRAITS.map((t) => {
      const v = c.traits[t]
      return [t, v === null ? null : stat([{ label: 'assigned', value: v }, ...fromGear(t)])]
    }),
  ) as Record<Trait, Stat | null>
  const traitValue = (t: Trait | undefined) => (t ? (traits[t]?.value ?? 0) : 0)
  const spellcastTrait = subclass?.spellcastTrait

  const evasion = cls
    ? stat([
        { label: cls.name, value: cls.startingEvasion },
        ...fromBonus('evasion'),
        ...fromGear('evasion'),
        ...(unarmed ? [{ label: 'I Am the Weapon', value: 1 }] : []),
        ...(has('untouchable')
          ? [{ label: 'Untouchable', value: Math.ceil(traitValue('agility') / 2) }]
          : []),
      ])
    : null

  const bareBones = unarmored && has('bare-bones')
  const armorScore = stat(
    [
      bareBones
        ? { label: 'Bare Bones', value: 3 + traitValue('strength') }
        : { label: armor?.name ?? 'Unarmored', value: armor?.baseScore ?? 0 },
      ...fromBonus('armor'),
      ...fromGear('armor'),
    ],
    MAX_ARMOR_SCORE,
  )

  const threshold = (key: 'major' | 'severe'): Stat => {
    const base: Part = armor
      ? { label: armor.name, value: armor.thresholds[key] }
      : bareBones
        ? { label: 'Bare Bones', value: BARE_BONES[key] }
        : { label: 'Unarmored', value: key === 'major' ? 0 : level }
    const shell = ancestryFeatures.some((f) => f.name === 'Shell')
    const enchanted = armor?.feature?.name === 'Enchanted'
    return stat([
      base,
      { label: 'level', value: level },
      ...fromBonus(key),
      ...fromGear('thresholds'),
      ...(shell ? [{ label: 'Shell', value: proficiency }] : []),
      ...(enchanted ? [{ label: 'Enchanted', value: traitValue(spellcastTrait) }] : []),
    ])
  }

  const hp = cls
    ? stat([{ label: cls.name, value: cls.startingHitPoints }, ...fromBonus('hp')])
    : null
  const stress = stat([{ label: 'base', value: BASE_STRESS }, ...fromBonus('stress')])

  const primary: SheetWeapon | undefined = unarmed
    ? {
        name: 'Brawler’s Strike',
        slug: null,
        trait: 'your choice',
        range: 'Melee',
        damage: damageRoll('d8+d6', proficiency),
        type: 'physical',
        burden: '',
        feature: null,
      }
    : sheetWeapon(primaryW, proficiency)

  const boost = ancestryFeatures.some((f) => f.name === 'Purposeful Design')
    ? c.boostedExperience
    : null
  const experiences = c.experiences
    .map((name, i) => ({ name: name.trim(), value: 2 + (boost === i ? 1 : 0) }))
    .filter((e) => e.name)

  const items = classItems(cls)
  const startingItems = [
    'A torch',
    '50 feet of rope',
    'Basic supplies',
    ...(c.potion ? [POTIONS[c.potion]] : []),
    ...(c.classItem !== null && items[c.classItem] ? [items[c.classItem] as string] : []),
  ]

  return {
    cls,
    subclass,
    community,
    ancestryName,
    ancestryFeatures,
    spellcastTrait,
    proficiency,
    traits,
    evasion,
    armorScore,
    hp,
    stress,
    major: threshold('major'),
    severe: threshold('severe'),
    primary,
    secondary: sheetWeapon(secondaryW, proficiency),
    armor,
    unarmored,
    loadout,
    vault,
    experiences,
    startingItems,
  }
}

/* ---- Progress ---- */

export const STEPS = [
  'class',
  'heritage',
  'traits',
  'gear',
  'experiences',
  'cards',
  'story',
] as const
export type Step = (typeof STEPS)[number]

/** Whether each builder step has everything the SRD asks for. Story is never required. */
export function progress(c: Character): Record<Step, boolean> {
  const cls = find.class(c.class)
  return {
    class: !!cls && !!find.subclass(c.subclass),
    heritage: !!find.ancestry(c.ancestry) && !!find.community(c.community),
    traits: traitsLeft(c).length === 0,
    gear:
      (!!find.weapon(c.primary) || (c.primary === UNARMED && cls?.slug === 'brawler')) &&
      (!!find.armor(c.armor) || c.armor === UNARMORED) &&
      c.potion !== null &&
      c.classItem !== null,
    experiences: c.experiences.every((e) => e.trim() !== ''),
    cards: c.cards.length === START_CARDS,
    story:
      !!cls &&
      cls.backgroundQuestions.every((_, i) => (c.background[i] ?? '').trim() !== '') &&
      c.connections.some((a) => (a ?? '').trim() !== ''),
  }
}

export const REQUIRED_STEPS: Step[] = STEPS.filter((s) => s !== 'story')

export function stepsDone(c: Character): number {
  const p = progress(c)
  return REQUIRED_STEPS.filter((s) => p[s]).length
}

/** Keep marks inside the slots the character has now (a new class can shrink them). */
export function clampPlay(c: Character): Character {
  const d = derive(c)
  const play = {
    ...c.play,
    hp: Math.min(c.play.hp, d.hp?.value ?? 0),
    stress: Math.min(c.play.stress, d.stress.value),
    armor: Math.min(c.play.armor, d.armorScore.value),
    hope: Math.min(c.play.hope, MAX_HOPE),
  }
  const same = (Object.keys(play) as (keyof Play)[]).every((k) => play[k] === c.play[k])
  return same ? c : { ...c, play }
}
