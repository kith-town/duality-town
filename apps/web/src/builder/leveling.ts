/**
 * Levelling up (SRD 2.0 p.53): tier achievements, two advancements, thresholds
 * and a domain card. A level-up is a draft until it has no problems; then it is
 * appended to the character and everything is derived again.
 *
 * Not built: multiclassing (listed as unavailable), exchanging an old card for a
 * new one, and cards whose text changes the sheet when taken.
 */
import {
  ADVANCEMENT_KINDS,
  ADVANCEMENTS,
  type Advancement,
  type AdvancementKind,
  type Character,
  derive,
  isAchievementLevel,
  type LevelUp,
  levelOf,
  MAX_LEVEL,
  MAX_SLOTS,
  slotsUsed,
  TRAITS,
  type Trait,
  tierOf,
} from './character'
import { DOMAIN_CARDS, type DomainCard } from './data'

export function emptyLevelUp(): LevelUp {
  return { advancements: [], card: null }
}

export type Option = {
  kind: AdvancementKind
  tier: number
  used: number
  slots: number
  cost: number
  /** Why it cannot be taken now, if it cannot. */
  blocked?: string
}

/** The highest level in a tier: an additional card from a tier's list is capped by it. */
const TIER_TOP = [1, 1, 4, 7, 10]

const cost = (a: Advancement) => ADVANCEMENTS[a?.kind]?.cost ?? 99
export const picksUsed = (draft: LevelUp) => draft.advancements.reduce((n, a) => n + cost(a), 0)
const cardsOf = (l: LevelUp) => [l.card, ...l.advancements.map((a) => a.card)]

/** Every card the character owns, including the ones picked in the draft. */
function owned(c: Character, draft: LevelUp): string[] {
  return [...c.cards, ...[...c.levels, draft].flatMap(cardsOf)].filter((s): s is string => !!s)
}

/** The character as it would be if the draft were confirmed as it stands. */
export function previewLevelUp(c: Character, draft: LevelUp): Character {
  return { ...c, levels: [...c.levels, draft] }
}

/**
 * Cards the character may take at the level being gained: class domains, that
 * level or lower. An additional card from a lower tier's list stops at that tier's top level.
 */
export function cardPool(c: Character, draft: LevelUp, fromTier?: number): DomainCard[] {
  const domains: string[] = derive(c).cls?.domains ?? []
  const level = Math.min(levelOf(c) + 1, fromTier ? (TIER_TOP[fromTier] ?? MAX_LEVEL) : MAX_LEVEL)
  const have = owned(c, draft)
  return DOMAIN_CARDS.filter(
    (k) => domains.includes(k.domain) && k.level <= level && !have.includes(k.slug),
  )
}

/** Whether a card could be this draft's level card, or the given advancement's additional card. */
export function cardAllowed(c: Character, draft: LevelUp, slug: string, fromTier?: number) {
  const without: LevelUp = {
    ...draft,
    card: draft.card === slug ? null : draft.card,
    advancements: draft.advancements
      .filter((a) => a && typeof a === 'object')
      .map((a) => (a.card === slug ? { ...a, card: null } : a)),
  }
  return cardPool(c, without, fromTier).some((k) => k.slug === slug)
}

/** Traits that cannot be raised at the level being gained: raised already in that tier, or in this draft. */
export function lockedTraits(c: Character, draft: LevelUp, except?: Advancement): Trait[] {
  const sameTier = tierOf(levelOf(c) + 1) === tierOf(levelOf(c))
  return [
    ...(sameTier ? derive(c).markedTraits : []),
    ...draft.advancements.filter((a) => a !== except).flatMap((a) => a.traits ?? []),
  ]
}

/** The advancement lists open at the level being gained, tier by tier, with slots left. */
export function advancementOptions(c: Character, draft: LevelUp): Option[] {
  const tier = tierOf(levelOf(c) + 1)
  const used = slotsUsed([...c.levels, draft])
  const left = 2 - picksUsed(draft)
  const all = [...c.levels, draft].flatMap((l) => l.advancements)
  const after = derive(previewLevelUp(c, draft))
  // Each traits pick already in the draft needs two traits, chosen yet or not.
  const traitsSpoken =
    (tierOf(levelOf(c) + 1) === tierOf(levelOf(c)) ? derive(c).markedTraits.length : 0) +
    2 * draft.advancements.filter((a) => a.kind === 'traits').length
  const options: Option[] = []
  for (let t = 2; t <= tier; t++)
    for (const kind of ADVANCEMENT_KINDS) {
      const def = ADVANCEMENTS[kind]
      if (def.from > t) continue
      const n = used[`${t}:${kind}`] ?? 0
      let blocked: string | undefined
      if (n >= def.slots) blocked = 'No slots left'
      else if (def.cost > left) blocked = left ? 'Needs both picks' : 'Both picks are used'
      else if (kind === 'subclass' && all.filter((a) => a.kind === 'subclass').length >= 2)
        blocked = 'You hold your Mastery card'
      else if (kind === 'traits' && TRAITS.length - traitsSpoken < 2)
        blocked = 'Fewer than two unmarked traits'
      else if (kind === 'hp' && (after.hp?.value ?? 0) >= MAX_SLOTS) blocked = 'Already at 12'
      else if (kind === 'stress' && after.stress.value >= MAX_SLOTS) blocked = 'Already at 12'
      else if (kind === 'card' && cardPool(c, draft, t).length < (draft.card ? 1 : 2))
        blocked = 'No cards left to take'
      options.push({ kind, tier: t, used: n, slots: def.slots, cost: def.cost, blocked })
    }
  return options
}

/**
 * What still stops the draft from being confirmed, in the order the flow asks
 * for it. It trusts nothing: a draft restored from storage is checked like a new one.
 */
export function levelUpProblems(c: Character, draft: LevelUp): string[] {
  const next = levelOf(c) + 1
  if (next > MAX_LEVEL) return ['Level 10 is the highest level']
  const problems = new Set<string>()
  const advs = Array.isArray(draft.advancements) ? draft.advancements : []
  if (isAchievementLevel(next) && !draft.experience?.trim())
    problems.add('Name your new Experience')

  const used = picksUsed({ ...draft, advancements: advs })
  if (used < 2) problems.add(used === 0 ? 'Choose two advancements' : 'Choose one more advancement')
  if (used > 2) problems.add('Only two advancements fit in a level')

  const tier = tierOf(next)
  const taken = slotsUsed([...c.levels, { ...draft, advancements: advs }])
  const locked = tierOf(levelOf(c)) === tier ? derive(c).markedTraits : []
  const expCount =
    c.experiences.length + [...c.levels, draft].filter((_, i) => isAchievementLevel(i + 2)).length
  const raised: Trait[] = []
  const cards = [draft.card, ...advs.map((a) => a?.card)].filter(Boolean)
  if (new Set(cards).size !== cards.length) problems.add('The same domain card is chosen twice')
  for (const a of advs) {
    if (!a || typeof a !== 'object') {
      problems.add('An advancement is not open at this level')
      continue
    }
    if (a.kind !== 'card' && a.card) problems.add('An advancement is not open at this level')
    const def = ADVANCEMENTS[a.kind]
    if (
      !def ||
      a.tier < def.from ||
      a.tier > tier ||
      (taken[`${a.tier}:${a.kind}`] ?? 0) > def.slots
    ) {
      problems.add('An advancement is not open at this level')
      continue
    }
    if (a.kind === 'traits') {
      const picked = [...new Set(a.traits ?? [])]
      if (picked.length !== 2) problems.add('Pick the two traits to raise')
      else if (picked.some((t) => !TRAITS.includes(t) || locked.includes(t) || raised.includes(t)))
        problems.add('A trait is already raised in this tier')
      raised.push(...picked)
    }
    if (a.kind === 'experiences') {
      const picked = [...new Set(a.experiences ?? [])]
      if (picked.length !== 2) problems.add('Pick the two Experiences to raise')
      else if (picked.some((i) => !Number.isInteger(i) || i < 0 || i >= expCount))
        problems.add('Pick the two Experiences to raise')
    }
    if (a.kind === 'card') {
      if (!a.card) problems.add('Pick your additional domain card')
      else if (a.card === draft.card || !cardAllowed(c, draft, a.card, a.tier))
        problems.add('The additional domain card is not one you can take')
    }
  }
  if (advs.filter((a) => a.kind === 'subclass').length + derive(c).subclassCards.length > 3)
    problems.add('You hold your Mastery card')

  if (!draft.card) problems.add('Pick this level’s domain card')
  else if (!cardAllowed(c, draft, draft.card))
    problems.add('This level’s domain card is not one you can take')
  return [...problems]
}

export function applyLevelUp(c: Character, draft: LevelUp): Character {
  if (levelUpProblems(c, draft).length) return c
  const next = levelOf(c) + 1
  const level: LevelUp = {
    ...(isAchievementLevel(next) ? { experience: draft.experience?.trim() } : {}),
    advancements: draft.advancements,
    card: draft.card,
  }
  // The store moves cards past the fifth into the vault when it saves.
  return { ...c, levels: [...c.levels, level] }
}

/** Take back the last level gained, and the cards it brought. */
export function undoLevel(c: Character): Character {
  const last = c.levels[c.levels.length - 1]
  if (!last) return c
  const lost = cardsOf(last)
  return {
    ...c,
    levels: c.levels.slice(0, -1),
    play: { ...c.play, vault: c.play.vault.filter((s) => !lost.includes(s)) },
  }
}
