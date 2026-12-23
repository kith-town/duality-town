/**
 * Levelling up (SRD 2.0 p.53): tier achievements, two advancements, thresholds
 * and a domain card. A level-up is a draft until it has no problems; then it is
 * appended to the character and everything is derived again.
 *
 * Multiclassing (p.54) is an advancement from level 5: it takes both picks,
 * can be taken once, and shares its tier's slot with the upgraded subclass
 * card. A level can also exchange one card held before it for another of the
 * same level or lower.
 */
import { ADVANCEMENT_KINDS, ADVANCEMENTS, type AdvancementKind } from './advancements'
import {
  type Advancement,
  type Character,
  derive,
  hasCombo,
  isAchievementLevel,
  type LevelUp,
  levelOf,
  MAX_LEVEL,
  MAX_SLOTS,
  multiclassOf,
  ownedCards,
  slotsUsed,
  TRAITS,
  type Trait,
  tierOf
} from './character'
import { DOMAIN_CARDS, type DomainCard, find } from './data'
import { ownSlots } from './selfCare'
import { openStances, stanceOf } from './stances'
import { openTraining, type Training } from './wilds'

/** A level still being made: what it holds, and what the player picks for it that is kept elsewhere. */
export type Draft = LevelUp & {
  /** Options for a Beastbound's companion (SRD p.20). */
  training?: Training[]
  /** Stances a Martial Artist learns (SRD p.12). */
  stances?: string[]
}

export function emptyLevelUp(): Draft {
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
export const TIER_TOP = [1, 1, 4, 7, 10]

const cost = (a: Advancement) => ADVANCEMENTS[a?.kind]?.cost ?? 99
export const picksUsed = (draft: LevelUp) => draft.advancements.reduce((n, a) => n + cost(a), 0)
const cardsOf = (l: LevelUp) => [l.card, ...l.advancements.map(a => a.card)]

/** Every card the character owns, including the ones picked in the draft. */
function owned(c: Character, draft: LevelUp): string[] {
  return ownedCards(c, [...c.levels, draft])
}

/** The character as it would be if the draft were confirmed as it stands. */
export function previewLevelUp(c: Character, draft: Draft): Character {
  return withPicks(
    {
      ...c,
      levels: [...c.levels, draft],
      play: { ...c.play, vault: vaultAfter(c, draft.exchange) }
    },
    draft
  )
}

/** The training and stances of a draft that the level has room for: an advancement taken back takes its room too. */
export function keptPicks(
  c: Character,
  draft: Draft,
  next: Character = { ...c, levels: [...c.levels, draft] }
): { training: Training[]; stances: string[] } {
  if (!draft.training?.length && !draft.stances?.length) return { training: [], stances: [] }
  const d = derive(next)
  const known = [...(c.stances ?? [])]
  const stances = (draft.stances ?? []).filter(s => {
    const open = known.length < d.stanceSlots && openStances(known, d.tier).some(x => x.slug === s)
    if (open) known.push(s)
    return open
  })
  let k = c.companion
  let room = d.companion?.toChoose ?? 0
  const training = (draft.training ?? []).filter(t => {
    if (!k || room < 1 || !openTraining(k).includes(t.option)) return false
    k = { ...k, training: [...k.training, t] }
    room -= 1
    return true
  })
  return { training, stances }
}

/** The character with the picks a level has room for. */
function withPicks(next: Character, draft: Draft): Character {
  const { training, stances } = keptPicks(next, draft, next)
  const k = next.companion
  return {
    ...next,
    ...(k && training.length
      ? { companion: { ...k, training: [...k.training, ...training] } }
      : {}),
    ...(stances.length ? { stances: [...(next.stances ?? []), ...stances] } : {})
  }
}

/**
 * The character after this level, its loadout settled: past the limit the newest
 * cards go to the vault, unless another was set aside for them.
 */
export function levelHand(c: Character, draft: Draft) {
  const next = previewLevelUp(c, draft)
  const { loadout, loadoutMax } = derive(next)
  const hand = loadout.slice(0, loadoutMax)
  const over = loadout.slice(loadoutMax)
  const down = (draft.aside ?? []).filter(s => hand.some(k => k.slug === s)).slice(0, over.length)
  const vault = [...next.play.vault, ...down, ...over.slice(down.length).map(k => k.slug)]
  return { after: derive({ ...next, play: { ...next.play, vault } }), hand, over, down }
}

/** An exchanged card's replacement sits where it did: in the vault if that one was. */
const vaultAfter = (c: Character, swap: LevelUp['exchange']): string[] =>
  swap?.out && swap.in
    ? c.play.vault.map(s => (s === swap.out ? (swap.in as string) : s))
    : c.play.vault

/**
 * Cards the character may take at the level being gained: class domains, that
 * level or lower. An additional card from a lower tier's list stops at that tier's top level.
 */
export function cardPool(c: Character, draft: LevelUp, fromTier?: number): DomainCard[] {
  const domains: string[] = derive(c).cls?.domains ?? []
  const next = levelOf(c) + 1
  const level = Math.min(next, fromTier ? (TIER_TOP[fromTier] ?? MAX_LEVEL) : MAX_LEVEL)
  // A multiclass domain gives cards at or below half the character's level, rounded up.
  const second = multiclassOf([...c.levels, draft])?.domain
  const have = owned(c, draft)
  return DOMAIN_CARDS.filter(
    k =>
      !have.includes(k.slug) &&
      ((domains.includes(k.domain) && k.level <= level) ||
        (k.domain === second && k.level <= Math.min(level, Math.ceil(next / 2))))
  )
}

/** Cards held before this level that the level could give up. */
export function exchangeable(c: Character): DomainCard[] {
  return ownedCards(c, c.levels)
    .map(s => find.card(s))
    .filter((k): k is DomainCard => !!k)
}

/** What a held card can be exchanged for: a card the level could grant, of that card's level or lower. */
export function exchangePool(c: Character, draft: LevelUp, out: string | null): DomainCard[] {
  const given = find.card(out)
  if (!given) return []
  const taken = [draft.card, ...draft.advancements.map(a => a.card)]
  return cardPool(c, { ...draft, exchange: null }).filter(
    k => k.level <= given.level && !taken.includes(k.slug)
  )
}

/** Whether a card could be this draft's level card, or the given advancement's additional card. */
export function cardAllowed(c: Character, draft: LevelUp, slug: string, fromTier?: number) {
  const without: LevelUp = {
    ...draft,
    card: draft.card === slug ? null : draft.card,
    advancements: draft.advancements
      .filter(a => a && typeof a === 'object')
      .map(a => (a.card === slug ? { ...a, card: null } : a))
  }
  return cardPool(c, without, fromTier).some(k => k.slug === slug)
}

/** Traits that cannot be raised at the level being gained: raised already in that tier, or in this draft. */
export function lockedTraits(c: Character, draft: LevelUp, except?: Advancement): Trait[] {
  const sameTier = tierOf(levelOf(c) + 1) === tierOf(levelOf(c))
  return [
    ...(sameTier ? derive(c).markedTraits : []),
    ...draft.advancements.filter(a => a !== except).flatMap(a => a.traits ?? [])
  ]
}

/** The advancement lists open at the level being gained, tier by tier, with slots left. */
export function advancementOptions(c: Character, draft: LevelUp): Option[] {
  const tier = tierOf(levelOf(c) + 1)
  const used = slotsUsed([...c.levels, draft])
  const left = 2 - picksUsed(draft)
  const all = [...c.levels, draft].flatMap(l => l.advancements)
  // The character's own slots: a bonus set by hand comes and goes, a level up stays.
  const after = derive(previewLevelUp({ ...c, play: { ...c.play, bonuses: [] } }, draft))
  // Each traits pick already in the draft needs two traits, chosen yet or not.
  const traitsSpoken =
    (tierOf(levelOf(c) + 1) === tierOf(levelOf(c)) ? derive(c).markedTraits.length : 0) +
    2 * draft.advancements.filter(a => a.kind === 'traits').length
  const options: Option[] = []
  for (let t = 2; t <= tier; t++)
    for (const kind of ADVANCEMENT_KINDS) {
      const def = ADVANCEMENTS[kind]
      if (def.from > t) continue
      if (kind === 'combo' && !hasCombo(previewLevelUp(c, draft))) continue
      const n = used[`${t}:${kind}`] ?? 0
      let blocked: string | undefined
      if (n >= def.slots) blocked = 'No slots left'
      else if (def.cost > left) blocked = left ? 'Needs both picks' : 'Both picks are used'
      else if (kind === 'subclass' && all.filter(a => a.kind === 'subclass').length >= 2)
        blocked = 'You hold your Mastery card'
      else if (kind === 'subclass' && used[`${t}:multiclass`])
        blocked = 'Crossed out by multiclassing in this tier'
      else if (kind === 'multiclass' && all.some(a => a.kind === 'multiclass'))
        blocked = 'You have multiclassed'
      else if (kind === 'multiclass' && used[`${t}:subclass`])
        blocked = 'Crossed out by this tier’s subclass card'
      else if (kind === 'traits' && TRAITS.length - traitsSpoken < 2)
        blocked = 'Fewer than two unmarked traits'
      else if (kind === 'hp' && ownSlots(c, after.hp?.value ?? 0) >= MAX_SLOTS)
        blocked = 'Already at 12'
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
  const cards = [draft.card, ...advs.map(a => a?.card)].filter(Boolean)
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
      else if (picked.some(t => !TRAITS.includes(t) || locked.includes(t) || raised.includes(t)))
        problems.add('A trait is already raised in this tier')
      raised.push(...picked)
    }
    if (a.kind === 'experiences') {
      const picked = [...new Set(a.experiences ?? [])]
      if (picked.length !== 2) problems.add('Pick the two Experiences to raise')
      else if (picked.some(i => !Number.isInteger(i) || i < 0 || i >= expCount))
        problems.add('Pick the two Experiences to raise')
    }
    if (a.kind === 'multiclass') {
      const m = a.multiclass
      const second = find.class(m?.class ?? null)
      const sub = find.subclass(m?.subclass ?? null)
      if (!second || !sub || !m?.domain)
        problems.add('Choose your multiclass: class, domain and subclass')
      else if (
        second.slug === c.class ||
        sub.class !== second.slug ||
        !(second.domains as string[]).includes(m.domain)
      )
        problems.add('The multiclass is not one you can take')
    }
    if (a.kind === 'combo' && !hasCombo(previewLevelUp(c, { ...draft, advancements: advs })))
      problems.add('An advancement is not open at this level')
    if (a.kind === 'multiclass' && (taken[`${a.tier}:subclass`] ?? 0) > 0)
      problems.add('An advancement is not open at this level')
    if (a.kind === 'subclass' && (taken[`${a.tier}:multiclass`] ?? 0) > 0)
      problems.add('An advancement is not open at this level')
    if (a.kind === 'card') {
      if (!a.card) problems.add('Pick your additional domain card')
      else if (a.card === draft.card || !cardAllowed(c, draft, a.card, a.tier))
        problems.add('The additional domain card is not one you can take')
    }
  }
  if (advs.filter(a => a.kind === 'subclass').length + derive(c).subclassCards.length > 3)
    problems.add('You hold your Mastery card')
  const multis = [...c.levels.flatMap(l => l.advancements), ...advs].filter(
    a => a?.kind === 'multiclass'
  )
  if (multis.length > 1) problems.add('You can multiclass once')

  const swap = draft.exchange
  if (swap && (swap.out || swap.in)) {
    if (!swap.out || !swap.in) problems.add('Finish the card exchange, or clear it')
    else if (
      !ownedCards(c, c.levels).includes(swap.out) ||
      !exchangePool(c, draft, swap.out).some(k => k.slug === swap.in)
    )
      problems.add('The card exchange is not one you can make')
  }

  if (!draft.card) problems.add('Pick this level’s domain card')
  else if (!cardAllowed(c, draft, draft.card))
    problems.add('This level’s domain card is not one you can take')
  return [...problems]
}

export function applyLevelUp(c: Character, draft: Draft): Character {
  if (levelUpProblems(c, draft).length) return c
  const next = levelOf(c) + 1
  const level: LevelUp = {
    ...(isAchievementLevel(next) ? { experience: draft.experience?.trim() } : {}),
    advancements: draft.advancements,
    card: draft.card,
    ...(draft.exchange?.out && draft.exchange.in ? { exchange: draft.exchange } : {}),
    ...(draft.aside?.length ? { aside: draft.aside } : {})
  }
  // The store moves cards past the fifth into the vault when it saves.
  return withPicks(
    {
      ...c,
      levels: [...c.levels, level],
      play: { ...c.play, vault: [...vaultAfter(c, level.exchange), ...(level.aside ?? [])] }
    },
    draft
  )
}

/** Take back the last level gained, and the cards it brought. */
export function undoLevel(c: Character): Character {
  const last = c.levels[c.levels.length - 1]
  if (!last) return c
  const lost = cardsOf(last)
  const swap = last.exchange
  const back = {
    ...c,
    levels: c.levels.slice(0, -1),
    play: {
      ...c.play,
      // An exchanged card comes back where its replacement sat.
      vault: c.play.vault
        .map(s => (swap && s === swap.in ? (swap.out as string) : s))
        .filter(s => !lost.includes(s))
    }
  }
  // Cards set aside for this level return to the loadout, while it has room.
  const { loadout, loadoutMax, companion, stanceSlots, tier } = derive(back)
  const aside = (last.aside ?? [])
    .map(s => (swap && s === swap.in ? (swap.out as string) : s))
    .filter(s => back.play.vault.includes(s))
    .slice(0, Math.max(0, loadoutMax - loadout.length))
  const vault = back.play.vault.filter(s => !aside.includes(s))
  // So do the companion's training and the stance learned with it.
  const k = back.companion
  const kept = (back.stances ?? [])
    .filter(s => (stanceOf(s)?.tier ?? 1) <= tier)
    .slice(0, stanceSlots)
  return {
    ...back,
    ...(k && k.training.length > (companion?.earned ?? 0)
      ? { companion: { ...k, training: k.training.slice(0, companion?.earned ?? 0) } }
      : {}),
    ...(kept.length < (back.stances ?? []).length ? { stances: kept } : {}),
    play: { ...back.play, vault }
  }
}
