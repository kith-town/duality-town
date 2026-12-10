/**
 * A player character: what the player chose (the build), what has happened at
 * the table since (play), and everything the SRD derives from the two.
 *
 * Only choices are stored. Evasion, thresholds, slots and the rest are worked
 * out by `derive`, each with the parts it was added up from, so the sheet can
 * show its working. Levels 2 to 10 are a list of level-ups, each holding what
 * was chosen at that level, so the whole sheet can be worked out again from scratch.
 */
import type { Feature } from 'daggerheart-reference'
import { type CampaignLink, has as hasRule, readLink } from '../campaigns/rulesets'
import {
  type Armor,
  type Class,
  type Community,
  type DomainCard,
  find,
  type Subclass,
  type Transformation,
  type Weapon,
} from './data'
import { cleanProjects, type Project } from './projects'
import { type Companion, type CompanionSheet, companionSheet, type Shape, shapeOf } from './wilds'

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
export const MAX_SLOTS = 12
export const START_CARDS = 2
export const MAX_LOADOUT = 5
/** Vampire's Feed: the most tokens its card holds (SRD 2.0 p.45). */
export const MAX_FEED = 6

/** `armor` when the character chose to wear none. */
export const UNARMORED = 'unarmored'
/** `primary` when a Brawler fights with no weapon. */
export const UNARMED = 'unarmed'

export type Potion = 'health' | 'stamina'
export const POTIONS: Record<Potion, string> = {
  health: 'Minor Health Potion',
  stamina: 'Minor Stamina Potion',
}

/** Something the player wrote onto the sheet themselves: no SRD entry behind it. */
export type Item = {
  name: string
  /** What it is or does, in the player's words. Empty when there is none. */
  note: string
  /** How many the character carries: 1 unless the player says otherwise. */
  qty: number
}

/** The most of one item the sheet counts. */
export const MAX_QTY = 999

/** A custom item, tidied: trimmed text and a whole quantity from 1 to 999. */
export function item(name: string, note = '', qty = 1): Item {
  const n = Number.isFinite(qty) ? Math.round(qty) : 1
  return { name: name.trim(), note: note.trim(), qty: Math.min(MAX_QTY, Math.max(1, n)) }
}

export type Play = {
  hp: number
  stress: number
  armor: number
  hope: number
  gold: { handfuls: number; bags: number; chest: number }
  /** Starting items the character no longer has, by their text. */
  spent: string[]
  /** Items picked up since creation, written by the player. */
  inventory: Item[]
  /** Acquired cards kept out of the loadout. */
  vault: string[]
  notes: string
  /** Conditions the character has now: Hidden, Restrained, Vulnerable. */
  conditions: string[]
  /** Cards on the sheet the player folded shut, by key. */
  collapsed: string[]
  /** Vampire's Feed: tokens on the card, 0 to 6. */
  feed: number
  /**
   * The most cards the loadout holds. Five, unless Reanimated cut it to one
   * (SRD 2.0 p.202); each downtime move spent on it raises it by one.
   */
  loadoutMax: number
  /** Limited uses spent and not yet refreshed, as `rests.ts` keys them. */
  used: string[]
  /**
   * The last session caught at each campaign table this character sat at, by
   * table id: a higher number in the campaign starts a new session here.
   */
  sessions: Record<string, number>
  /** Short rests taken since the last long one: after three, the next is long. */
  shortRests: number
  /** The Beastform a Druid is in now, by slug. */
  beastform: string | null
  /** The lower-tier form a Legendary or Mythic Beast is built on. */
  beastBase: string | null
  /** Evolution: the trait raised by 1 until the form is dropped. */
  beastTrait: Trait | null
  /** Stress marked on a Beastbound Ranger's companion. */
  companionStress: number
  /**
   * What an ability card counts (tokens, Favor, an Unstoppable Die), keyed as
   * its uses are: "class:Unstoppable", "card:spellcharge". See `abilities.ts`.
   */
  counters: Record<string, number>
  /**
   * Scars (SRD p.53), each a crossed-out Hope slot, held as the note of its
   * lasting mark and how it might heal.
   */
  scars: string[]
  /**
   * What the campaign's rules track (`builder/RulesPanel.tsx`): Wither tokens,
   * Credits, Scrap, switches as 0 or 1, and a GM's trackers as "hb:<rule>:<tracker>".
   */
  rules: Record<string, number>
  /** Words a campaign rule asks for, such as the flight artifact. */
  ruleText: Record<string, string>
  /** Long-term projects worked on in downtime, each with its countdown. See `projects.ts`. */
  projects: Project[]
}

/** The tiers' advancement options. `cost: 2` takes both of a level's picks. */
export const ADVANCEMENTS = {
  traits: { label: 'Two traits', gain: '+1 to two unmarked traits', slots: 3, cost: 1, from: 2 },
  hp: { label: 'Hit Point slot', gain: '+1 Hit Point slot', slots: 2, cost: 1, from: 2 },
  stress: { label: 'Stress slot', gain: '+1 Stress slot', slots: 2, cost: 1, from: 2 },
  experiences: {
    label: 'Two Experiences',
    gain: '+1 to two Experiences',
    slots: 1,
    cost: 1,
    from: 2,
  },
  card: { label: 'Domain card', gain: 'An additional domain card', slots: 1, cost: 1, from: 2 },
  evasion: { label: 'Evasion', gain: '+1 Evasion', slots: 1, cost: 1, from: 2 },
  subclass: { label: 'Subclass card', gain: 'Your next subclass card', slots: 1, cost: 1, from: 3 },
  proficiency: { label: 'Proficiency', gain: '+1 Proficiency', slots: 1, cost: 2, from: 3 },
  // Brawler (SRD 2.0 p.10): "Once per tier, you can increase your Combo Die by one step as a
  // level advancement option." One slot in each tier's list, for a character with Combo Strike.
  combo: { label: 'Combo Die', gain: 'Your Combo Die one step larger', slots: 1, cost: 1, from: 2 },
  multiclass: {
    label: 'Multiclass',
    gain: 'A second class: its class feature, one of its domains and a foundation card',
    slots: 1,
    cost: 2,
    from: 3,
  },
} as const
export type AdvancementKind = keyof typeof ADVANCEMENTS
export const ADVANCEMENT_KINDS = Object.keys(ADVANCEMENTS) as AdvancementKind[]

/** One advancement taken at a level, from a tier's list (your tier or a lower one). */
export type Advancement = {
  kind: AdvancementKind
  /** The tier list whose slot it marks. */
  tier: number
  /** `traits`: the two traits raised. */
  traits?: Trait[]
  /** `experiences`: the two Experiences raised, by position. */
  experiences?: number[]
  /** `card`: the extra card taken. */
  card?: string | null
  /** `multiclass`: the class added, the one domain taken from it and the subclass whose foundation card is held. */
  multiclass?: { class: string | null; domain: string | null; subclass: string | null }
}

export type LevelUp = {
  /** Levels 2, 5 and 8: the new Experience the tier achievement grants. */
  experience?: string
  advancements: Advancement[]
  /** The domain card every level grants. */
  card: string | null
  /** A card held before this level, given up for another of its level or lower (SRD p.54). */
  exchange?: { out: string | null; in: string | null } | null
}

/** Vitality (Blade 5): two of these, for good. */
export const VITALITY = {
  stress: 'One Stress slot',
  hp: 'One Hit Point slot',
  thresholds: '+2 to damage thresholds',
} as const
export type VitalityGain = keyof typeof VITALITY
export type CardChoices = {
  /** Vitality: the two benefits taken. */
  vitality?: VitalityGain[]
  /** Master of the Craft (Grace 9): two Experiences for +2 each, or one for +3, by position. */
  craft?: number[]
}
/** Cards whose text sends them to the vault for good once taken. */
export const VAULT_FOR_GOOD = ['vitality', 'master-of-the-craft']

/**
 * Every card the character holds, in the order gained. A level's exchange
 * puts the new card where the old one was.
 */
export function ownedCards(c: Pick<Character, 'cards'>, levels: LevelUp[]): string[] {
  let held = [...c.cards]
  for (const l of levels) {
    const swap = l.exchange
    if (swap?.out && swap.in) held = held.map((s) => (s === swap.out ? (swap.in as string) : s))
    for (const s of [l.card, ...l.advancements.map((a) => a.card)]) if (s) held.push(s)
  }
  return held
}

/** The multiclass a character has taken, once all three of its choices are made. */
export function multiclassOf(levels: LevelUp[]) {
  const m = levels.flatMap((l) => l.advancements).find((a) => a.kind === 'multiclass')?.multiclass
  const cls = find.class(m?.class ?? null)
  const subclass = find.subclass(m?.subclass ?? null)
  if (!cls || !subclass || !m?.domain) return null
  if (subclass.class !== cls.slug || !(cls.domains as string[]).includes(m.domain)) return null
  return { cls, subclass, domain: m.domain }
}

export const MAX_LEVEL = 10
export const CONDITIONS = ['Hidden', 'Restrained', 'Vulnerable'] as const
export const tierOf = (level: number) => (level <= 1 ? 1 : level <= 4 ? 2 : level <= 7 ? 3 : 4)
/** Levels whose tier achievement grants an Experience and +1 Proficiency. */
export const isAchievementLevel = (level: number) => level === 2 || level === 5 || level === 8

export type Character = {
  id: string
  version: 1
  updatedAt: number
  name: string
  pronouns: string
  /** One entry per level gained: `levels[0]` is level 2. */
  levels: LevelUp[]
  class: string | null
  subclass: string | null
  /** The ancestry the first feature comes from. */
  ancestry: string | null
  /** Mixed Ancestry: the ancestry the second feature comes from. Null means the same one. */
  ancestry2: string | null
  community: string | null
  /**
   * A transformation card (SRD 2.0 p.42), held as if part of the heritage and
   * outside the loadout's five. Optional, by the GM's leave; a PC has at most one.
   */
  transformation: string | null
  /** Answers to the transformation's questions, by position. */
  transformationAnswers: string[]
  /** Shapeshifter's Only Skin Deep: which ancestry feature is kept, 0 or 1. */
  skinDeep: number | null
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
  /** The player's own artwork for the sheet (`portrait.ts`), or none. */
  portrait: Portrait | null
  /** A Beastbound Ranger's animal companion (`wilds.ts`), once set up. */
  companion: Companion | null
  /** What was chosen for the cards that change the sheet when taken. */
  cardChoices: CardChoices
  /** What an import (`demiplane.ts`) says to check, until the player deletes each one. */
  importNotes?: string[]
  /**
   * Private: nobody else reads this sheet from its address (`/build/c/<id>/`, `server/shares.ts`).
   * Unset, anyone who opens the address of a character saved to an account reads it.
   */
  private?: boolean
  /** The campaign this character plays in and its rules, as last seen (`campaigns/rulesets.ts`). */
  campaign?: CampaignLink | null
  play: Play
}

/**
 * Where a character's artwork is. `upload`: in the account's storage (R2),
 * served at `/api/portraits/<key>/`. `local`: in this browser only, beside
 * the character in localStorage, until the player signs in and it is uploaded.
 */
export type Portrait = { kind: 'upload'; key: string } | { kind: 'local' }

export function newCharacter(id: string): Character {
  return {
    id,
    version: 1,
    updatedAt: Date.now(),
    name: '',
    pronouns: '',
    levels: [],
    class: null,
    subclass: null,
    ancestry: null,
    ancestry2: null,
    community: null,
    transformation: null,
    transformationAnswers: [],
    skinDeep: null,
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
    portrait: null,
    companion: null,
    cardChoices: {},
    campaign: null,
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
      conditions: [],
      collapsed: [],
      feed: 0,
      loadoutMax: MAX_LOADOUT,
      used: [],
      sessions: {},
      shortRests: 0,
      beastform: null,
      beastBase: null,
      beastTrait: null,
      companionStress: 0,
      counters: {},
      scars: [],
      rules: {},
      ruleText: {},
      projects: [],
    },
  }
}

/** Fill in what an older save lacks. */
export function upgrade(c: Character): Character {
  const fresh = newCharacter(c.id)
  const levels = (Array.isArray(c.levels) ? c.levels : []).map((l) => ({
    ...l,
    advancements: Array.isArray(l?.advancements) ? l.advancements : [],
    card: l?.card ?? null,
  }))
  const play = { ...fresh.play, ...c.play }
  // Saves before custom items had notes and counts held plain names.
  const inventory = (Array.isArray(play.inventory) ? play.inventory : [])
    .map((i: Item | string) =>
      typeof i === 'string' ? item(i) : item(String(i?.name ?? ''), String(i?.note ?? ''), i?.qty),
    )
    .filter((i) => i.name)
  const scars = Array.isArray(play.scars) ? play.scars.map((x) => String(x ?? '')) : []
  return {
    ...fresh,
    ...c,
    levels,
    campaign: readLink(c.campaign),
    play: { ...play, inventory, scars, projects: cleanProjects(play.projects) },
  }
}

export const levelOf = (c: Character) => 1 + c.levels.length

/* ---- Choices ---- */

/** Picking a class clears what belonged to the old one alone. */
export function setClass(c: Character, slug: string): Character {
  if (c.class === slug) return c
  const domains: string[] = find.class(slug)?.domains ?? []
  return {
    ...c,
    class: slug,
    subclass: null,
    // A level 1 card stays if the new class draws from its domain too.
    cards: c.cards.filter((k) => domains.includes(find.card(k)?.domain ?? '')),
    levels: [],
    classItem: null,
    background: [],
    connections: [],
    primary: c.primary === UNARMED ? null : c.primary,
    play: { ...c.play, vault: [] },
  }
}

/**
 * Take a transformation, or none. A character holds one at most, so a new one
 * replaces the old, and what belonged to the old one (answers, Feed tokens,
 * the kept ancestry feature) goes with it. Reanimated starts the loadout at
 * one card, as the SRD's rule for gaining it says (SRD 2.0 p.202).
 */
export function setTransformation(c: Character, slug: string | null): Character {
  if (c.transformation === slug) return c
  return {
    ...c,
    transformation: slug,
    transformationAnswers: [],
    skinDeep: slug === 'shapeshifter' ? 0 : null,
    play: {
      ...c.play,
      feed: 0,
      loadoutMax: slug === 'reanimated' ? 1 : MAX_LOADOUT,
    },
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

/** A spread of the pool for this build, with what each trait's place rests on. */
export type TraitSuggestion = {
  traits: Record<Trait, number>
  /** What in the build uses each trait: a weapon, the Spellcast trait, a feature that names it. */
  reasons: Record<Trait, string[]>
  /** False when nothing chosen so far points at a trait, and the spread is only a general one. */
  fromBuild: boolean
}

/** The order ties fall in: the site's own choice, with no rule behind it. */
const TRAIT_TIEBREAK: Trait[] = [
  'agility',
  'instinct',
  'presence',
  'finesse',
  'knowledge',
  'strength',
]
/** A feature uses a trait when it asks for a roll with it or makes a weapon of it. */
const TRAIT_NAMED =
  /\b(Agility|Strength|Finesse|Instinct|Presence|Knowledge)(?= (?:Reaction Roll|Roll|weapon)\b)/g

/**
 * The site's own suggestion, worked out from the choices made so far: the trait
 * the primary weapon attacks with and the Spellcast trait come first, then the
 * secondary weapon's, then traits that chosen features name. It is not the
 * spread printed on the official character guides, which are not in the SRD.
 */
export function suggestTraits(c: Character): TraitSuggestion {
  const score = Object.fromEntries(TRAITS.map((t) => [t, 0])) as Record<Trait, number>
  const reasons = Object.fromEntries(TRAITS.map((t) => [t, [] as string[]])) as Record<
    Trait,
    string[]
  >
  const add = (t: string | undefined, points: number, reason: string) => {
    const trait = TRAITS.find((x) => x === t)
    if (!trait) return
    score[trait] += points
    if (!reasons[trait].includes(reason)) reasons[trait].push(reason)
  }
  const cls = find.class(c.class)
  const subclass = find.subclass(c.subclass)
  const casts = subclass
    ? [subclass]
    : (cls?.subclasses ?? []).map((s) => find.subclass(s)).filter((s): s is Subclass => !!s)
  const shared = new Set(casts.map((s) => s.spellcastTrait)).size === 1
  for (const s of casts)
    add(
      s.spellcastTrait,
      subclass || shared ? 4 : 2,
      subclass || shared ? 'Spellcast' : `Spellcast (${s.name})`,
    )
  const weaponTrait = (w: Weapon | undefined) =>
    w?.trait === 'spellcast' ? (shared ? casts[0]?.spellcastTrait : undefined) : w?.trait
  const primary = find.weapon(c.primary)
  const secondary = find.weapon(c.secondary)
  add(weaponTrait(primary), 4, primary?.name ?? '')
  add(weaponTrait(secondary), 1.5, secondary?.name ?? '')
  const first = find.ancestry(c.ancestry)
  const second = find.ancestry(c.ancestry2) ?? first
  const features = [
    cls?.hopeFeature,
    ...(cls?.classFeatures ?? []),
    ...(subclass?.foundation ?? []),
    first?.features[0],
    second?.features[1],
    ...(find.community(c.community)?.features ?? []),
    ...c.cards.map((slug) => find.card(slug)),
  ]
  for (const f of features) {
    if (!f) continue
    for (const t of new Set([...f.text.matchAll(TRAIT_NAMED)].map((m) => m[1]?.toLowerCase())))
      add(t, 1, f.name)
  }
  const fromBuild = TRAITS.some((t) => score[t] > 0)
  const order = [...TRAITS].sort(
    (a, b) => score[b] - score[a] || TRAIT_TIEBREAK.indexOf(a) - TRAIT_TIEBREAK.indexOf(b),
  )
  const traits = Object.fromEntries(order.map((t, i) => [t, TRAIT_POOL[i]])) as Record<
    Trait,
    number
  >
  return { traits, reasons, fromBuild }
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

/**
 * Subclass features that add a level 1 card at creation: School of Knowledge's
 * Prepared ("Take an additional domain card of your level or lower…", SRD 2.0 p.31).
 */
const EXTRA_START_CARD = ['Prepared']

/** How many level 1 cards the build takes: two, or three with Prepared. */
export function startCards(c: Pick<Character, 'subclass'>): number {
  const sub = find.subclass(c.subclass)
  return START_CARDS + (sub?.foundation.some((f) => EXTRA_START_CARD.includes(f.name)) ? 1 : 0)
}

/** Take a subclass of the class. One that holds fewer level 1 cards keeps the newest. */
export function setSubclass(c: Character, slug: string | null): Character {
  const next = { ...c, subclass: slug }
  const keep = startCards(next)
  if (c.cards.length <= keep) return next
  const dropped = c.cards.slice(0, c.cards.length - keep)
  return {
    ...next,
    cards: c.cards.slice(-keep),
    play: { ...c.play, vault: c.play.vault.filter((s) => !dropped.includes(s)) },
  }
}

/** Take a level 1 card, or put it back. A pick past the build's count replaces the oldest. */
export function toggleCard(c: Character, slug: string): Character {
  if (c.cards.includes(slug)) {
    return {
      ...c,
      cards: c.cards.filter((s) => s !== slug),
      play: { ...c.play, vault: c.play.vault.filter((s) => s !== slug) },
    }
  }
  const gained = c.levels.flatMap((l) => [l.card, ...l.advancements.map((a) => a.card)])
  if (gained.includes(slug)) return c
  return { ...c, cards: [...c.cards, slug].slice(-startCards(c)) }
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

/** "d8+1" with 1 more is "d8+2"; "d10" is "d10+1". */
export function addFlat(dice: string, n: number): string {
  if (!n) return dice
  const m = dice.match(/^(.*?)([+−-])(\d+)$/)
  const flat = m ? (m[2] === '+' ? 1 : -1) * Number(m[3]) + n : n
  const head = m ? (m[1] ?? '') : dice
  return flat === 0 ? head : `${head}${flat < 0 ? '−' : '+'}${Math.abs(flat)}`
}

/** "d8+1" at Proficiency 2 is "2d8+1": Proficiency multiplies the dice, not the flat bonus. */
export function damageRoll(dice: string, proficiency: number): string {
  return dice.replace(/(?<!\d)d(\d+)/g, `${proficiency}d$1`)
}

type Target = 'evasion' | 'armor' | 'thresholds' | 'severe' | 'attack' | Trait
const TARGETS: Record<string, Target> = {
  Evasion: 'evasion',
  'Armor Score': 'armor',
  'damage thresholds': 'thresholds',
  'attack rolls': 'attack',
  Agility: 'agility',
  Strength: 'strength',
  Finesse: 'finesse',
  Instinct: 'instinct',
  Presence: 'presence',
  Knowledge: 'knowledge',
}
const GEAR_MOD =
  /([+−-])(\d+) (?:to )?(?:your )?(all character traits and Evasion|Evasion|Armor Score|damage thresholds|Severe damage threshold|attack rolls|Agility|Strength|Finesse|Instinct|Presence|Knowledge)\b/g

/** The flat bonuses a weapon or armor feature states, such as "+2 to Armor Score; −1 to Evasion". */
export function gearMods(
  feature: { name: string; text: string } | null,
): { target: Target; value: number; label: string }[] {
  if (!feature) return []
  return [...feature.text.matchAll(GEAR_MOD)].flatMap((m) => {
    const value = (m[1] === '+' ? 1 : -1) * Number(m[2])
    const targets: Target[] =
      m[3] === 'all character traits and Evasion'
        ? [...TRAITS, 'evasion']
        : m[3] === 'Severe damage threshold'
          ? ['severe']
          : [TARGETS[m[3] ?? '']].filter((t): t is Target => !!t)
    return targets.map((target) => ({ target, value, label: feature.name }))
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
/** Subclass features, on any of the three cards, by name. */
const SUBCLASS_BONUS: Record<string, Bonus> = {
  Rugged: { severe: 3 },
  Unwavering: { major: 1, severe: 1 },
  Unrelenting: { major: 2, severe: 2 },
  Undaunted: { major: 3, severe: 3 },
  'At Ease': { stress: 1 },
  Battlemage: { hp: 1 },
  'Fleeting Shadow': { evasion: 1 },
  Ascendant: { severe: 4 },
}
/** Bare Bones (Valor 1): base thresholds while unarmored, by tier. */
const BARE_BONES = [
  { major: 9, severe: 19 },
  { major: 11, severe: 24 },
  { major: 13, severe: 31 },
  { major: 15, severe: 38 },
]

export type SheetWeapon = {
  name: string
  slug: string | null
  trait: string
  range: string
  damage: string
  type: string
  burden: string
  tier: number
  feature: { name: string; text: string } | null
  /** Flat bonus to attack rolls from the weapon's own feature. */
  attackBonus: number
  /** The dice as printed on the weapon, before Proficiency. */
  dice: string
  /** Features of the other weapon that change this one, such as Paired. */
  notes: { name: string; text: string }[]
  page?: number
}

export type Derived = {
  level: number
  tier: number
  cls: Class | undefined
  subclass: Subclass | undefined
  /** The subclass cards held: Foundation, then Specialization, then Mastery. */
  subclassCards: { stage: string; features: Feature[] }[]
  /** Traits raised in this tier, which cannot be raised again until the next. */
  markedTraits: Trait[]
  community: Community | undefined
  transformation: Transformation | undefined
  /** Shapeshifter: the ancestry feature set aside by Only Skin Deep, and where it came from. */
  skinDeepAside: { feature: Feature; index: number } | undefined
  /** Demigod's Gifted: the bonus to action, reaction and damage rolls. */
  rollBonus: number
  /** The most cards the loadout holds now. */
  loadoutMax: number
  /** "Elf", or "Elf / Orc" for a Mixed Ancestry. */
  ancestryName: string
  /** One ancestry, or the two halves of a mixed one, for links. */
  ancestries: { name: string; slug: string; page: number }[]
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
  experiences: { index: number; name: string; value: number }[]
  /** Starting inventory from the build, before anything is spent. */
  startingItems: string[]
  /** The class has the Beastform feature. */
  canBeast: boolean
  /** The Beastform the character is in now. */
  beast: Shape | null
  /** That form's attack, drawn and rolled as a weapon is. */
  beastAttack: SheetWeapon | undefined
  /** The second class, its chosen domain and the subclass whose foundation card is held. */
  multi: { cls: Class; subclass: Subclass; domain: string } | null
  /** The subclass grants an animal companion. */
  hasCompanion: boolean
  companion: CompanionSheet | null
  /** Six, or seven with a companion's Light in the Dark, less a slot per scar. */
  hopeMax: number
  /** Hope slots crossed out by scars. */
  scarred: number
  /** Grimdark's Shadow-Touched: damage bonus equal to the scars (SRD p.195), or 0. */
  shadowBonus: number
  /** Combo Strike's die: a d4, one step larger for each Combo Die advancement. Null without it. */
  comboDie: string | null
}

/** Whether a class (or a multiclass) gives Combo Strike, and so the Combo Die advancement. */
export function hasCombo(c: Pick<Character, 'class' | 'levels'>): boolean {
  return [find.class(c.class), multiclassOf(c.levels)?.cls].some((k) =>
    k?.classFeatures.some((f) => f.name === 'Combo Strike'),
  )
}
const COMBO_DICE = ['d4', 'd6', 'd8', 'd10', 'd12']

export function sheetWeapon(w: Weapon | undefined, proficiency: number): SheetWeapon | undefined {
  if (!w) return undefined
  return {
    name: w.name,
    slug: w.slug,
    trait: w.trait,
    range: w.range,
    damage: damageRoll(w.damage.dice, proficiency),
    dice: w.damage.dice,
    type: w.damage.type,
    burden: w.burden,
    tier: w.tier,
    feature: w.feature,
    attackBonus: gearMods(w.feature)
      .filter((m) => m.target === 'attack')
      .reduce((n, m) => n + m.value, 0),
    notes: [],
    page: w.source.page,
  }
}

/** How many times each advancement has been taken from each tier's list, as "tier:kind". */
export function slotsUsed(levels: LevelUp[]): Record<string, number> {
  const used: Record<string, number> = {}
  for (const l of levels)
    for (const a of l.advancements) {
      const key = `${a.tier}:${a.kind}`
      used[key] = (used[key] ?? 0) + 1
    }
  return used
}

/** The relic that gives a lasting +1 to each trait (SRD p.76). */
export const TRAIT_RELICS: Record<Trait, string> = {
  agility: 'Stride Relic',
  strength: 'Bolster Relic',
  finesse: 'Control Relic',
  instinct: 'Attune Relic',
  presence: 'Charm Relic',
  knowledge: 'Enlighten Relic',
}

/**
 * Lasting trait bonuses from what the character carries: one trait relic,
 * matched by name ("You can only carry one relic", SRD p.76), and any other
 * item whose note is a lasting bonus in the SRD's own words, such as
 * "You gain a +1 bonus to your Knowledge." (a GM's homebrew item).
 */
export function itemBonuses(
  c: Pick<Character, 'play'>,
): { trait: Trait; name: string; value: number }[] {
  const simple = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
  const out: { trait: Trait; name: string; value: number }[] = []
  let relic = false
  for (const item of c.play?.inventory ?? []) {
    const name = simple(item.name)
    const t = TRAITS.find((x) => name === simple(TRAIT_RELICS[x]))
    if (t) {
      if (!relic) out.push({ trait: t, name: TRAIT_RELICS[t], value: 1 })
      relic = true
      continue
    }
    const m =
      /^you gain a \+(\d) bonus to your (agility|strength|finesse|instinct|presence|knowledge)\.?$/i.exec(
        (item.note ?? '').trim(),
      )
    if (m)
      out.push({
        trait: (m[2] as string).toLowerCase() as Trait,
        name: item.name,
        value: Number(m[1]),
      })
  }
  return out
}

export function derive(c: Character): Derived {
  const cls = find.class(c.class)
  const subclass = find.subclass(c.subclass)
  const community = find.community(c.community)
  const first = find.ancestry(c.ancestry)
  const second = find.ancestry(c.ancestry2) ?? first
  const transformation = find.transformation(c.transformation)
  const heritage = [first?.features[0], second?.features[1]].filter((f): f is Feature => !!f)
  // Only Skin Deep: a Shapeshifter has the benefit of one ancestry feature.
  const keep =
    transformation?.slug === 'shapeshifter' && heritage.length > 1 ? (c.skinDeep ?? 0) : null
  const ancestryFeatures = keep === null ? heritage : heritage.filter((_, i) => i === keep)
  const asideIndex = keep === null ? -1 : 1 - keep
  const asideFeature = heritage[asideIndex]
  const skinDeepAside = asideFeature ? { feature: asideFeature, index: asideIndex } : undefined
  const gifted = transformation?.features.some((f) => f.name === 'Gifted') ? 1 : 0
  const scarred = (c.play.scars ?? []).length
  // Shadow-Touched adds the scars to damage, while the campaign plays by that rule.
  const shadow =
    hasRule(c.campaign?.rules, 'grimdark.shadow-pcs') && c.play.rules?.shadow ? scarred : 0
  /** A weapon's damage with Gifted and Shadow-Touched added. */
  const boosted = (w: SheetWeapon | undefined): SheetWeapon | undefined =>
    w && gifted + shadow ? { ...w, damage: addFlat(w.damage, gifted + shadow) } : w
  const ancestryName =
    first && second && first !== second ? `${first.name} / ${second.name}` : (first?.name ?? '')

  const level = levelOf(c)
  const tier = tierOf(level)
  const canBeast = [cls, multiclassOf(c.levels)?.cls].some((k) =>
    k?.classFeatures.some((f) => f.name === 'Beastform'),
  )
  const beast = canBeast ? shapeOf(c.play.beastform ?? null, c.play.beastBase ?? null) : null
  const advs = c.levels.flatMap((l, i) => l.advancements.map((a) => ({ ...a, level: i + 2 })))
  const count = (kind: AdvancementKind) => advs.filter((a) => a.kind === kind).length
  const fromLevels = (kind: AdvancementKind): Part[] =>
    count(kind) ? [{ label: 'advancements', value: count(kind) }] : []
  const proficiency =
    1 + c.levels.filter((_, i) => isAchievementLevel(i + 2)).length + count('proficiency')
  const markedTraits = advs
    .filter((a) => a.kind === 'traits' && tierOf(a.level) === tier)
    .flatMap((a) => a.traits ?? [])
  const armor = find.armor(c.armor)
  const unarmored = !armor
  const unarmed = c.primary === UNARMED && cls?.slug === 'brawler'
  const primaryW = find.weapon(c.primary)
  const secondaryW = find.weapon(c.secondary)
  const cards = ownedCards(c, c.levels)
    .map((s) => find.card(s ?? null))
    .filter((x): x is DomainCard => !!x)
  const vaulted = (k: DomainCard) =>
    c.play.vault.includes(k.slug) || VAULT_FOR_GOOD.includes(k.slug)
  const loadout = cards.filter((k) => !vaulted(k))
  const vault = cards.filter(vaulted)
  const holds = (slug: string) => cards.some((k) => k.slug === slug)
  const multi = multiclassOf(c.levels)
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
  const stages = ['Foundation', 'Specialization', 'Mastery'] as const
  const subclassCards = subclass
    ? stages.slice(0, 1 + Math.min(2, count('subclass'))).map((stage) => ({
        stage,
        features: subclass[stage.toLowerCase() as 'foundation' | 'specialization' | 'mastery'],
      }))
    : []
  for (const f of [
    ...subclassCards.flatMap((s) => s.features),
    ...(multi?.subclass.foundation ?? []),
  ]) {
    const bonus = SUBCLASS_BONUS[f.name]
    if (bonus) bonuses.push({ label: f.name, bonus })
  }
  // Vitality's two benefits last for good, wherever the card sits.
  const vitality = holds('vitality') ? [...new Set(c.cardChoices?.vitality ?? [])].slice(0, 2) : []
  if (vitality.length)
    bonuses.push({
      label: 'Vitality',
      bonus: {
        ...(vitality.includes('stress') ? { stress: 1 } : {}),
        ...(vitality.includes('hp') ? { hp: 1 } : {}),
        ...(vitality.includes('thresholds') ? { major: 2, severe: 2 } : {}),
      },
    })
  const craft = holds('master-of-the-craft')
    ? [...new Set(c.cardChoices?.craft ?? [])].slice(0, 2)
    : []
  const fromBonus = (key: keyof Bonus): Part[] =>
    bonuses.flatMap((b) => (b.bonus[key] ? [{ label: b.label, value: b.bonus[key] }] : []))

  const carried = itemBonuses(c)
  const traits = Object.fromEntries(
    TRAITS.map((t) => {
      const v = c.traits[t]
      const raised = advs.filter((a) => a.kind === 'traits' && a.traits?.includes(t)).length
      return [
        t,
        v === null
          ? null
          : stat([
              { label: 'assigned', value: v },
              { label: 'advancements', value: raised },
              ...fromGear(t),
              ...carried
                .filter((b) => b.trait === t)
                .map((b) => ({ label: b.name, value: b.value })),
            ]),
      ]
    }),
  ) as Record<Trait, Stat | null>
  const traitValue = (t: Trait | undefined) => (t ? (traits[t]?.value ?? 0) : 0)
  const spellcastTrait = subclass?.spellcastTrait

  const evasion = cls
    ? stat([
        { label: cls.name, value: cls.startingEvasion },
        ...fromBonus('evasion'),
        ...fromLevels('evasion'),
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
      ...(armor && has('armorer') ? [{ label: 'Armorer', value: 1 }] : []),
    ],
    MAX_ARMOR_SCORE,
  )

  const threshold = (key: 'major' | 'severe'): Stat => {
    const base: Part = armor
      ? { label: armor.name, value: armor.thresholds[key] }
      : bareBones
        ? { label: 'Bare Bones', value: BARE_BONES[tier - 1]?.[key] ?? 0 }
        : { label: 'Unarmored', value: key === 'major' ? 0 : level }
    const shell = ancestryFeatures.some((f) => f.name === 'Shell')
    const enchanted = armor?.feature?.name === 'Enchanted'
    return stat([
      base,
      { label: 'level', value: level },
      ...fromBonus(key),
      ...fromGear('thresholds'),
      ...(key === 'severe' ? fromGear('severe') : []),
      ...(armor && has('fortified-armor') ? [{ label: 'Fortified Armor', value: 2 }] : []),
      ...(key === 'severe' && has('rise-up') ? [{ label: 'Rise Up', value: proficiency }] : []),
      ...(shell ? [{ label: 'Shell', value: proficiency }] : []),
      ...(enchanted ? [{ label: 'Enchanted', value: traitValue(spellcastTrait) }] : []),
    ])
  }

  const hp = cls
    ? stat(
        [
          { label: cls.name, value: cls.startingHitPoints },
          ...fromBonus('hp'),
          ...fromLevels('hp'),
        ],
        MAX_SLOTS,
      )
    : null
  const stress = stat(
    [{ label: 'base', value: BASE_STRESS }, ...fromBonus('stress'), ...fromLevels('stress')],
    MAX_SLOTS,
  )

  const primary: SheetWeapon | undefined = unarmed
    ? {
        name: 'Brawler’s Strike',
        slug: null,
        trait: 'your choice',
        range: 'Melee',
        damage: damageRoll('d8+d6', proficiency),
        dice: 'd8+d6',
        type: 'physical',
        burden: '',
        tier,
        feature: null,
        attackBonus: 0,
        notes: [],
      }
    : sheetWeapon(primaryW, proficiency)

  const boost = ancestryFeatures.some((f) => f.name === 'Purposeful Design')
    ? c.boostedExperience
    : null
  const experiences = [
    ...c.experiences,
    ...c.levels.flatMap((l, i) => (isAchievementLevel(i + 2) ? [l.experience ?? ''] : [])),
  ]
    .map((name, index) => ({
      index,
      name: name.trim(),
      value:
        2 +
        (boost === index ? 1 : 0) +
        (craft.includes(index) ? (craft.length === 1 ? 3 : 2) : 0) +
        advs.filter((a) => a.kind === 'experiences' && a.experiences?.includes(index)).length,
    }))
    .filter((e) => e.name)
  if (primary && secondaryW?.feature && /primary weapon/.test(secondaryW.feature.text))
    primary.notes.push(secondaryW.feature)

  const items = classItems(cls)
  const startingItems = [
    'A torch',
    '50 feet of rope',
    'Basic supplies',
    ...(c.potion ? [POTIONS[c.potion]] : []),
    ...(c.classItem !== null && items[c.classItem] ? [items[c.classItem] as string] : []),
  ]

  const owned = [
    ...subclassCards.flatMap((s) => s.features),
    ...(multi?.subclass.foundation ?? []),
  ].map((f) => f.name)
  const hasCompanion = owned.includes('Companion')
  const companion =
    hasCompanion && c.companion
      ? companionSheet(
          c.companion,
          level -
            1 +
            (owned.includes('Expert Training') ? 1 : 0) +
            (owned.includes('Advanced Training') ? 2 : 0),
          experiences.length,
        )
      : null

  return {
    level,
    tier,
    cls,
    subclass,
    subclassCards,
    markedTraits,
    community,
    transformation,
    skinDeepAside,
    rollBonus: gifted,
    loadoutMax: Math.max(1, Math.min(MAX_LOADOUT, c.play.loadoutMax ?? MAX_LOADOUT)),
    ancestryName,
    ancestries: [...new Set([first, second])]
      .filter((a) => !!a)
      .map((a) => ({ name: a.name, slug: a.slug, page: a.source.page })),
    ancestryFeatures,
    spellcastTrait,
    proficiency,
    // Gifted adds to every action and reaction roll, which a trait is rolled with,
    // so the shield shows it; Evasion and the rest above used the trait alone.
    traits:
      gifted || beast
        ? (Object.fromEntries(
            TRAITS.map((t) => {
              const s = traits[t]
              return [
                t,
                s
                  ? stat([
                      ...s.parts,
                      { label: 'Gifted', value: gifted },
                      {
                        label: beast?.name ?? '',
                        value: beast?.trait === t ? beast.traitBonus : 0,
                      },
                      { label: 'Evolution', value: beast && c.play.beastTrait === t ? 1 : 0 },
                    ])
                  : null,
              ]
            }),
          ) as Record<Trait, Stat | null>)
        : traits,
    evasion:
      evasion && beast?.evasion
        ? stat([...evasion.parts, { label: beast.name, value: beast.evasion }])
        : evasion,
    canBeast,
    beast,
    beastAttack: beast
      ? {
          name: beast.name,
          slug: null,
          trait: beast.trait,
          range: beast.attack.range,
          damage: damageRoll(beast.attack.dice, proficiency),
          dice: beast.attack.dice,
          type: beast.attack.type,
          burden: '',
          tier: beast.tier,
          feature: null,
          attackBonus: 0,
          notes: [],
          page: beast.page,
        }
      : undefined,
    hasCompanion,
    companion,
    multi,
    hopeMax: Math.max(0, MAX_HOPE + (companion?.hopeSlot ? 1 : 0) - scarred),
    scarred,
    shadowBonus: shadow,
    comboDie: hasCombo(c)
      ? (COMBO_DICE[Math.min(COMBO_DICE.length - 1, count('combo'))] ?? null)
      : null,
    armorScore,
    hp,
    stress,
    major: threshold('major'),
    severe: threshold('severe'),
    primary: boosted(primary),
    secondary: boosted(sheetWeapon(secondaryW, proficiency)),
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
    cards: c.cards.length === startCards(c),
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
  // More than five cards in hand: the newest go to the vault.
  const overflow = d.loadout.slice(d.loadoutMax).map((k) => k.slug)
  const play = {
    ...c.play,
    vault: overflow.length ? [...c.play.vault, ...overflow] : c.play.vault,
    hp: Math.min(c.play.hp, d.hp?.value ?? 0),
    stress: Math.min(c.play.stress, d.stress.value),
    armor: Math.min(c.play.armor, d.armorScore.value),
    hope: Math.min(c.play.hope, d.hopeMax),
    companionStress: Math.max(
      0,
      Math.min(c.play.companionStress ?? 0, d.companion?.stressSlots ?? 0),
    ),
    // A character who can no longer take a form is not in one.
    beastform: d.beast ? c.play.beastform : null,
    feed: Math.max(0, Math.min(c.play.feed ?? 0, MAX_FEED)),
  }
  const same = (Object.keys(play) as (keyof Play)[]).every((k) => play[k] === c.play[k])
  return same ? c : { ...c, play }
}
