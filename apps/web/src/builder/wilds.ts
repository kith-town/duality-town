/**
 * The Druid's Beastform (SRD 2.0 p.14-18) and the Beastbound Ranger's
 * companion (p.21-22): what each adds to a character, as plain functions.
 */
import { RANGES } from '../lib/words'
import type { Trait } from './character'
import { BEASTFORMS, find } from './data'

type Feature = { name: string; text: string }

/* ---- Beastform ---- */

/**
 * Legendary Beast and Mythic Beast are a lower-tier form made larger (p.18):
 * the form it is built on, what it adds, and how far its damage die grows.
 */
const EVOLVED: Record<
  string,
  { baseTier: number; damage: number; trait: number; evasion: number; dieSteps: number }
> = {
  'legendary-beast': { baseTier: 1, damage: 6, trait: 1, evasion: 2, dieSteps: 0 },
  'mythic-beast': { baseTier: 2, damage: 9, trait: 2, evasion: 3, dieSteps: 1 }
}
/**
 * The hybrids (p.18): how many lower-tier forms one is made of and from which tiers, what it takes
 * from them, and the Stress it costs on top of the transformation's own.
 */
const HYBRIDS: Record<
  string,
  { forms: number; tier: number; advantages: number; features: number; stress: number }
> = {
  'legendary-hybrid': { forms: 2, tier: 2, advantages: 4, features: 2, stress: 1 },
  'mythic-hybrid': { forms: 3, tier: 3, advantages: 5, features: 3, stress: 2 }
}

export const isEvolved = (slug: string) => slug in EVOLVED
export const isHybrid = (slug: string) => slug in HYBRIDS

/** The forms a character of this tier can take. */
export const formsFor = (tier: number) => BEASTFORMS.filter(b => b.tier <= tier)
/** The forms a Legendary or Mythic Beast can be built on. */
export const basesFor = (slug: string) =>
  BEASTFORMS.filter(b => b.tier <= (EVOLVED[slug]?.baseTier ?? 0) && b.attack)

/** What a hybrid is made of: its forms by slug, its advantages, and its features as `featureKey`. */
export type Hybrid = { forms: string[]; advantages: string[]; features: string[] }
export const NO_HYBRID: Hybrid = { forms: [], advantages: [], features: [] }

/** The forms a hybrid can be made of. */
export const partsFor = (slug: string) =>
  BEASTFORMS.filter(b => b.tier <= (HYBRIDS[slug]?.tier ?? 0) && b.attack && !isHybrid(b.slug))

/** Two forms can share a feature's name with different rules, such as Carrier. */
export type FormFeature = Feature & { key: string; from: string }

/**
 * What can be taken from the forms chosen, and how much of it the hybrid takes: all of it, where
 * the forms share so much that there is less than the rules ask for.
 */
export function hybridOffers(slug: string, forms: string[]) {
  const rule = HYBRIDS[slug]
  const from = partsFor(slug).filter(b => forms.includes(b.slug))
  const advantages = [...new Set(from.flatMap(b => b.advantages ?? []))]
  const features: FormFeature[] = []
  for (const b of from)
    for (const f of b.features)
      if (!features.some(x => x.name === f.name && x.text === f.text))
        features.push({ name: f.name, text: f.text, key: `${b.slug}:${f.name}`, from: b.name })
  return {
    forms: rule?.forms ?? 0,
    advantages,
    features,
    advantagesToTake: Math.min(rule?.advantages ?? 0, advantages.length),
    featuresToTake: Math.min(rule?.features ?? 0, features.length)
  }
}

/** The choices that still hold: a form put back takes what came from it. */
export function trimHybrid(slug: string, x: Hybrid): Hybrid {
  const parts = partsFor(slug).map(b => b.slug)
  const most = HYBRIDS[slug]?.forms ?? 0
  const forms = [...new Set(x.forms)].filter(f => parts.includes(f)).slice(0, most)
  const o = hybridOffers(slug, forms)
  return {
    forms,
    advantages: o.advantages.filter(a => x.advantages.includes(a)).slice(0, o.advantagesToTake),
    features: o.features
      .filter(f => x.features.includes(f.key))
      .map(f => f.key)
      .slice(0, o.featuresToTake)
  }
}

/** Whether every choice a hybrid asks for is made. */
export function hybridDone(slug: string, x: Hybrid): boolean {
  const o = hybridOffers(slug, x.forms)
  return (
    x.forms.length === o.forms &&
    x.advantages.length === o.advantagesToTake &&
    x.features.length === o.featuresToTake
  )
}

const DIE_SIZES = [4, 6, 8, 10, 12, 20]
/** "d6+2" one size up is "d8+2". */
export function stepDie(dice: string, steps: number): string {
  return dice.replace(/d(\d+)/g, (_, n) => {
    const i = DIE_SIZES.indexOf(Number(n))
    return `d${i < 0 ? n : DIE_SIZES[Math.min(DIE_SIZES.length - 1, i + steps)]}`
  })
}

const plus = (dice: string, n: number) => {
  if (!n) return dice
  const m = dice.match(/^(.*)\+(\d+)$/)
  return m ? `${m[1]}+${Number(m[2]) + n}` : `${dice}+${n}`
}

/** A Beastform as the character wears it, with a base form folded in. */
export type Shape = {
  slug: string
  name: string
  examples: string
  tier: number
  page: number
  trait: Trait
  traitBonus: number
  evasion: number
  attack: { range: string; dice: string; type: string }
  advantages: string[]
  features: Feature[]
}

/** The form a character is in; null when the choice is not complete. */
export function shapeOf(
  slug: string | null,
  baseSlug: string | null,
  hybrid?: Hybrid | null
): Shape | null {
  const form = find.beastform(slug)
  if (!form) return null
  const evolved = EVOLVED[form.slug]
  const base = evolved ? basesFor(form.slug).find(b => b.slug === baseSlug) : form
  if (!base?.attack || !base.traitBonus) return null
  // A hybrid with nothing chosen yet, as older saves have it, still says what to choose.
  const made = hybrid && isHybrid(form.slug) ? trimHybrid(form.slug, hybrid) : null
  const taken = made
    ? hybridOffers(form.slug, made.forms).features.filter(f => made.features.includes(f.key))
    : []
  return {
    slug: form.slug,
    name: evolved ? `${form.name}: ${base.name}` : form.name,
    examples: base.examples,
    tier: form.tier,
    page: form.source.page,
    trait: base.attack.trait,
    traitBonus: base.traitBonus.bonus + (evolved?.trait ?? 0),
    evasion: (base.evasionBonus ?? 0) + (evolved?.evasion ?? 0),
    attack: {
      range: base.attack.range,
      dice: plus(stepDie(base.attack.damage, evolved?.dieSteps ?? 0), evolved?.damage ?? 0),
      type: base.attack.damageType
    },
    advantages: made?.advantages ?? base.advantages ?? [],
    features: evolved
      ? [...base.features, ...form.features]
      : taken.length
        ? taken.map(f => ({ name: f.name, text: f.text }))
        : form.features
  }
}

/** What transforming costs: a Stress, or 3 Hope with Evolution; hybrids add Stress. */
export function transformCost(slug: string, evolution: boolean): { stress: number; hope: number } {
  const extra = HYBRIDS[slug]?.stress ?? 0
  return evolution ? { stress: extra, hope: 3 } : { stress: 1 + extra, hope: 0 }
}

/* ---- Companion ---- */

export const TRAINING = {
  intelligent: {
    name: 'Intelligent',
    gain: 'Your companion gains a permanent +1 bonus to a Companion Experience of your choice.',
    repeat: true
  },
  light: {
    name: 'Light in the Dark',
    gain: 'Use this as an additional Hope slot your character can mark.',
    repeat: false
  },
  comfort: {
    name: 'Creature Comfort',
    gain: 'Once per rest, when you take time during a quiet moment to give your companion love and attention, you can gain a Hope or you can both clear a Stress.',
    repeat: false
  },
  armored: {
    name: 'Armored',
    gain: 'When your companion takes damage, you can mark one of your Armor Slots instead of marking one of their Stress.',
    repeat: false
  },
  vicious: {
    name: 'Vicious',
    gain: 'Increase your companion’s damage dice or range by one step (d6 to d8, Close to Far, etc.).',
    repeat: true
  },
  resilient: {
    name: 'Resilient',
    gain: 'Your companion gains an additional Stress slot.',
    repeat: true
  },
  bonded: {
    name: 'Bonded',
    gain: 'When you mark your last Hit Point, your companion rushes to your side to comfort you. Roll a number of d6s equal to the unmarked Stress slots they have and mark them. If any roll a 6, your companion helps you up. Clear your last Hit Point and return to the scene.',
    repeat: false
  },
  aware: {
    name: 'Aware',
    gain: 'Your companion gains a permanent +2 bonus to their Evasion.',
    repeat: true
  }
} as const
export type TrainingId = keyof typeof TRAINING

export type Training = {
  option: TrainingId
  /** Intelligent: which Companion Experience it raises. */
  experience?: number
  /** Vicious: what it steps up. */
  step?: 'damage' | 'range'
}

export type Companion = {
  name: string
  /** What kind of animal they are. */
  animal: string
  /** Their standard attack, described. */
  attack: string
  damageType: 'physical' | 'magic'
  experiences: string[]
  /**
   * Stress slots before Resilient. The SRD text gives no number, so the player
   * sets it from their companion sheet.
   */
  stressSlots: number
  training: Training[]
}

export const newCompanion = (): Companion => ({
  name: '',
  animal: '',
  attack: '',
  damageType: 'physical',
  experiences: ['', ''],
  stressSlots: 3,
  training: []
})

const COMPANION_DICE = [6, 8, 10, 12]
export const COMPANION_EVASION = 10

export type CompanionSheet = {
  evasion: number
  stressSlots: number
  die: string
  range: string
  experiences: { index: number; name: string; value: number }[]
  /** Training options the character has earned, and those not yet chosen. */
  earned: number
  toChoose: number
  hopeSlot: boolean
  has: (id: TrainingId) => boolean
}

/** Training the subclass's later cards give on their own (p.20). */
const TRAINED_BY: Record<string, number> = { 'Expert Training': 1, 'Advanced Training': 2 }

/**
 * The companion's numbers. The training a character has earned is one option per
 * level gained with the companion, plus the subclass's own features (p.20, p.22).
 */
export function companionSheet(
  k: Companion,
  levels: number,
  experiences: number,
  features: string[] = []
): CompanionSheet {
  const earned = features.reduce((n, f) => n + (TRAINED_BY[f] ?? 0), levels)
  const taken = k.training.slice(0, earned)
  const count = (id: TrainingId) => taken.filter(t => t.option === id).length
  const steps = (what: 'damage' | 'range') =>
    taken.filter(t => t.option === 'vicious' && (t.step ?? 'damage') === what).length
  const names = Array.from({ length: Math.max(2, experiences) }, (_, i) => k.experiences[i] ?? '')
  return {
    evasion: COMPANION_EVASION + 2 * count('aware'),
    stressSlots: k.stressSlots + count('resilient'),
    die: `d${COMPANION_DICE[Math.min(COMPANION_DICE.length - 1, steps('damage'))]}`,
    range: RANGES[Math.min(RANGES.length - 1, steps('range'))] ?? 'Melee',
    experiences: names.map((name, index) => ({
      index,
      name: name.trim(),
      value: 2 + taken.filter(t => t.option === 'intelligent' && t.experience === index).length
    })),
    earned,
    toChoose: Math.max(0, earned - k.training.length),
    hopeSlot: count('light') > 0,
    has: id => count(id) > 0
  }
}

/** Options still open to take: the one-time ones only once. */
export const openTraining = (k: Companion) =>
  (Object.keys(TRAINING) as TrainingId[]).filter(
    id => TRAINING[id].repeat || !k.training.some(t => t.option === id)
  )
