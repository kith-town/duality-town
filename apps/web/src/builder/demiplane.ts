/**
 * A character from Demiplane's Daggerheart sheet, from the fillable PDF its
 * "Export to PDF" writes. Demiplane has no API, and its terms forbid fetching
 * its pages, so the player exports the PDF themselves and the browser reads
 * the form fields from that file (`demiplane-pdf.ts`); nothing is sent anywhere.
 *
 * The PDF holds the sheet as it is now, not the choices that made it. The
 * level 1 build is read straight off it; levels 2 and up are worked back from
 * what changed (Evasion, slots, Proficiency, traits, Experiences, cards) and
 * checked level by level against the same rules the Level up page uses. What
 * does not fit, or is not in the SRD, is left out and listed, never guessed.
 */
import {
  ADVANCEMENTS,
  type Advancement,
  type AdvancementKind,
  type Character,
  clampPlay,
  derive,
  type Item,
  isAchievementLevel,
  item,
  type LevelUp,
  MAX_LEVEL,
  newCharacter,
  START_CARDS,
  TRAIT_POOL,
  TRAITS,
  type Trait,
  tierOf,
  UNARMORED,
  upgrade,
} from './character'
import {
  ANCESTRIES,
  ARMOR,
  CLASSES,
  COMMUNITIES,
  DOMAIN_CARDS,
  type DomainCard,
  find,
  SUBCLASSES,
  WEAPONS,
} from './data'
import { applyLevelUp, levelUpProblems } from './leveling'

/** Form fields by name: text fields as strings, checkboxes as true or false. */
export type PdfFields = Record<string, string | boolean>

export type DemiplaneImport = {
  character: Character
  /** What did not come across, or came across as a best reading, in the player's terms. */
  notes: string[]
}

/** Thrown with a message fit to show the person importing. */
export class DemiplaneError extends Error {}

/** Names compared the way the PDF writes them: it drops apostrophes and accents. */
export const norm = (s: string) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

function byName<T extends { name: string }>(list: T[], name: string): T | undefined {
  const n = norm(name)
  return n ? list.find((x) => norm(x.name) === n) : undefined
}

const text = (f: PdfFields, key: string) => {
  const v = f[key]
  return typeof v === 'string' ? v.trim() : ''
}
const ticked = (f: PdfFields, key: string) => f[key] === true
/** How many of `prefix.0`, `prefix.1`… are ticked (any depth: `armor_slot.0.2`). */
const tally = (f: PdfFields, prefix: string) =>
  Object.keys(f).filter((k) => k.startsWith(`${prefix}.`) && f[k] === true).length
const int = (f: PdfFields, key: string) => {
  const n = Number.parseInt(text(f, key).replace(/[−–]/g, '-'), 10)
  return Number.isFinite(n) ? n : null
}
/** "Natural Climber: You have…" → "Natural Climber". */
const featureName = (s: string) => s.split(':')[0]?.trim() ?? ''

/** The six-trait spreads the pool allows, each once. */
function spreads(): number[][] {
  const out = new Set<string>()
  const walk = (left: number[], acc: number[]) => {
    if (!left.length) return void out.add(acc.join(','))
    left.forEach((v, i) => {
      walk([...left.slice(0, i), ...left.slice(i + 1)], [...acc, v])
    })
  }
  walk([...TRAIT_POOL], [])
  return [...out].map((s) => s.split(',').map(Number))
}

/** How many Experiences a character has at a level: two, then one per tier achievement. */
const experiencesAt = (level: number) => 2 + [2, 5, 8].filter((l) => l <= level).length

/** The most a trait can be raised by a level: once in each tier past the first. */
const raisesBy = (level: number) => tierOf(level) - 1

type Need = {
  traits: Record<Trait, number>
  /** Times each Experience was raised, by position. */
  experiences: number[]
  hp: number
  stress: number
  evasion: number
  card: number
  subclass: number
  proficiency: number
  multiclass: number
}

type Plan = { level: number; picks: Advancement[] }[]

/**
 * Two advancements per level, from levels 2 to `level`, that use up `need`
 * within the tier lists' slots, raising a trait once a tier and leaving
 * `marked` as the traits raised in the last tier (when the sheet says). A
 * depth-first search: a character is at most 18 picks.
 */
function schedule(level: number, need: Need, marked: Trait[] | null): Plan | null {
  const used: Record<string, number> = {}
  const raisedIn: Record<number, Set<Trait>> = { 2: new Set(), 3: new Set(), 4: new Set() }
  const left = structuredClone(need)
  const last = tierOf(level)
  let budget = 50_000
  const plan: Plan = []

  const options = (lvl: number): Advancement[] => {
    const tier = tierOf(lvl)
    const out: Advancement[] = []
    const kinds: AdvancementKind[] = [
      'multiclass',
      'proficiency',
      'subclass',
      'card',
      'evasion',
      'hp',
      'stress',
      'experiences',
      'traits',
    ]
    for (const kind of kinds) {
      const def = ADVANCEMENTS[kind]
      for (let t = tier; t >= def.from; t--) {
        if ((used[`${t}:${kind}`] ?? 0) >= def.slots) continue
        if (kind === 'subclass' && used[`${t}:multiclass`]) continue
        if (kind === 'multiclass' && used[`${t}:subclass`]) continue
        if (kind === 'traits') {
          if (Object.values(left.traits).every((n) => n === 0)) break
          const open = TRAITS.filter(
            (x) =>
              left.traits[x] > 0 &&
              !raisedIn[tier]?.has(x) &&
              (tier !== last || !marked || marked.includes(x)),
          )
          for (let i = 0; i < open.length; i++)
            for (let j = i + 1; j < open.length; j++)
              out.push({ kind, tier: t, traits: [open[i] as Trait, open[j] as Trait] })
          break
        }
        if (kind === 'experiences') {
          const have = experiencesAt(lvl)
          const open = left.experiences.flatMap((n, i) => (n > 0 && i < have ? [i] : []))
          for (let i = 0; i < open.length; i++)
            for (let j = i + 1; j < open.length; j++)
              out.push({ kind, tier: t, experiences: [open[i] as number, open[j] as number] })
          break
        }
        if (left[kind] > 0) out.push({ kind, tier: t })
      }
    }
    return out
  }

  const take = (a: Advancement, lvl: number, sign: 1 | -1) => {
    const key = `${a.tier}:${a.kind}`
    used[key] = (used[key] ?? 0) + sign
    if (a.kind === 'traits')
      for (const t of a.traits ?? []) {
        left.traits[t] -= sign
        if (sign > 0) raisedIn[tierOf(lvl)]?.add(t)
        else raisedIn[tierOf(lvl)]?.delete(t)
      }
    else if (a.kind === 'experiences')
      for (const i of a.experiences ?? []) left.experiences[i] = (left.experiences[i] ?? 0) - sign
    else left[a.kind] -= sign
  }

  const done = () =>
    Object.values(left.traits).every((n) => n === 0) &&
    left.experiences.every((n) => n === 0) &&
    (['hp', 'stress', 'evasion', 'card', 'subclass', 'proficiency', 'multiclass'] as const).every(
      (k) => left[k] === 0,
    ) &&
    (!marked || last < 2 || [...(raisedIn[last] ?? [])].sort().join() === [...marked].sort().join())

  const keyOf = (a: Advancement) =>
    `${a.kind}:${a.tier}:${(a.traits ?? []).join()}:${(a.experiences ?? []).join()}`

  const walk = (lvl: number): boolean => {
    if (--budget < 0) return false
    if (lvl > level) return done()
    const opts = options(lvl)
    for (const a of opts) {
      const cost = ADVANCEMENTS[a.kind].cost
      if (cost === 2) {
        take(a, lvl, 1)
        plan.push({ level: lvl, picks: [a] })
        if (walk(lvl + 1)) return true
        plan.pop()
        take(a, lvl, -1)
        continue
      }
      take(a, lvl, 1)
      // The second pick is chosen after the first, so its slots and traits see it. A pair
      // is tried in one order only: the other order reaches the same place.
      const seconds = options(lvl).filter(
        (b) => ADVANCEMENTS[b.kind].cost === 1 && keyOf(b) >= keyOf(a),
      )
      for (const b of seconds) {
        take(b, lvl, 1)
        plan.push({ level: lvl, picks: [a, b] })
        if (walk(lvl + 1)) return true
        plan.pop()
        take(b, lvl, -1)
      }
      take(a, lvl, -1)
    }
    return false
  }
  return walk(2) ? plan : null
}

/**
 * Domain cards into the places a character gains them: two at level 1, one
 * each level, one per card advancement. A card fits a place by its domain and
 * level; a bipartite matching finds an arrangement if there is one.
 */
function placeCards(
  cards: DomainCard[],
  slots: { level: number; cap: number; multiDomain: string | null }[],
  domains: string[],
  vaulted: string[],
): (DomainCard | null)[] {
  const fits = (k: DomainCard, s: (typeof slots)[number]) =>
    (domains.includes(k.domain) && k.level <= s.cap) ||
    (k.domain === s.multiDomain && k.level <= Math.min(s.cap, Math.ceil(s.level / 2)))
  const owner: (number | null)[] = slots.map(() => null)
  const tryCard = (ci: number, seen: Set<number>): boolean => {
    for (let si = 0; si < slots.length; si++) {
      if (seen.has(si) || !fits(cards[ci] as DomainCard, slots[si] as (typeof slots)[number]))
        continue
      seen.add(si)
      const held = owner[si]
      if (held === null || held === undefined || tryCard(held, seen)) {
        owner[si] = ci
        return true
      }
    }
    return false
  }
  // Loadout cards before vaulted ones, so a card with no place is one kept aside; then
  // highest level first, so a low card does not take the only high place.
  const rank = (k: DomainCard | undefined) =>
    (k && vaulted.includes(k.slug) ? 100 : 0) - (k?.level ?? 0)
  const order = cards.map((_, i) => i).sort((a, b) => rank(cards[a]) - rank(cards[b]))
  for (const ci of order) tryCard(ci, new Set())
  return owner.map((ci) => (ci === null ? null : (cards[ci] ?? null)))
}

const TIER_TOP = [1, 1, 4, 7, 10]

/** Read a Demiplane Daggerheart sheet's form fields into a character with a new id. */
export function fromDemiplane(f: PdfFields, id: string): DemiplaneImport {
  if (!('heritage' in f) || !('domain_card_name.0.0' in f) || !('hope_feature' in f))
    throw new DemiplaneError(
      'This PDF is not a Daggerheart character sheet exported from Demiplane.',
    )
  const notes: string[] = []
  const miss = (what: string, name: string) =>
    notes.push(`${what} “${name}” is not in the SRD, so it was left out.`)
  let c = newCharacter(id)
  c.name = text(f, 'name')
  c.pronouns = text(f, 'pronouns')

  // Class and subclass: "Wizard - School of Knowledge", and the subclass card's own fields.
  const [className = '', subName = ''] = text(f, 'class').split(/\s+[-–—]\s+/)
  const cls = byName(CLASSES, text(f, 'subclass_class_1') || className)
  const sub = byName(SUBCLASSES, text(f, 'subclass_name_1') || subName)
  if (cls) {
    c.class = cls.slug
    if (sub?.class === cls.slug) c.subclass = sub.slug
    else if (subName || text(f, 'subclass_name_1'))
      miss('The subclass', text(f, 'subclass_name_1') || subName)
  } else if (className) miss('The class', className)

  // Heritage, by the features the sheet lists: that also finds a Mixed Ancestry.
  const f1 = featureName(text(f, 'ancestry_feature_1'))
  const f2 = featureName(text(f, 'ancestry_feature_2'))
  const first =
    ANCESTRIES.find((a) => norm(a.features[0]?.name ?? '') === norm(f1)) ??
    byName(ANCESTRIES, text(f, 'ancestry_name'))
  const second = ANCESTRIES.find((a) => norm(a.features[1]?.name ?? '') === norm(f2))
  if (first) {
    c.ancestry = first.slug
    if (second && second !== first) c.ancestry2 = second.slug
  } else if (text(f, 'ancestry_name')) miss('The ancestry', text(f, 'ancestry_name'))
  const community = byName(COMMUNITIES, text(f, 'community_name'))
  if (community) c.community = community.slug
  else if (text(f, 'community_name')) miss('The community', text(f, 'community_name'))

  // Gear.
  const weapon = (key: string, what: string) => {
    const name = text(f, key)
    if (!name || name === '-') return null
    const w = byName(WEAPONS, name)
    if (!w) miss(what, name)
    return w?.slug ?? null
  }
  c.primary = weapon('primary_weapon_name', 'The primary weapon')
  c.secondary = weapon('secondary_weapon_name', 'The secondary weapon')
  const armorName = text(f, 'armor_name')
  const armor = armorName && armorName !== '-' ? byName(ARMOR, armorName) : undefined
  c.armor = armor?.slug ?? (armorName && armorName !== '-' ? null : UNARMORED)
  if (armorName && armorName !== '-' && !armor) miss('The armor', armorName)

  // Inventory: one comma-separated line. Starting items the site knows are matched to them.
  const carried = text(f, 'inventory')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const classItemNames = cls?.classItems.split(' or ').map(norm) ?? []
  const STARTING = ['atorch', '50feetofrope', 'basicsupplies']
  const extra: Item[] = []
  for (const thing of carried) {
    const n = norm(thing)
    if (STARTING.includes(n)) continue
    if (n === 'minorhealthpotion' && c.potion === null) c.potion = 'health'
    else if (n === 'minorstaminapotion' && c.potion === null) c.potion = 'stamina'
    else if (classItemNames.includes(n) && c.classItem === null)
      c.classItem = classItemNames.indexOf(n)
    else extra.push(item(thing))
  }
  // Weapons carried in the inventory: the site keeps them as items, with their line as a note.
  for (const key of Object.keys(f).filter((k) => k.startsWith('inventory_weapon_name.'))) {
    const name = text(f, key)
    if (!name) continue
    const i = key.split('.')[1]
    const line = [
      text(f, `inventory_weapon_trait.${i}`),
      text(f, `inventory_weapon_damage.${i}`),
      text(f, `inventory_weapon_feature.${i}`),
    ]
      .filter((s) => s && s !== '-')
      .join(', ')
    const held = extra.find((x) => norm(x.name) === norm(name))
    if (held) Object.assign(held, item(held.name, line, held.qty))
    else extra.push(item(name, line))
  }

  // Experiences: the first two are level 1's, the next ones the tier achievements'.
  const exps: { name: string; value: number }[] = []
  for (let i = 0; text(f, `experience_name.${i}`) || `experience_name.${i}` in f; i++) {
    const name = text(f, `experience_name.${i}`)
    if (name) exps.push({ name, value: int(f, `experience_bonus.${i}`) ?? 2 })
    if (i > 20) break
  }
  c.experiences = [exps[0]?.name ?? '', exps[1]?.name ?? '']

  // Domain cards, with whether each sits in the vault.
  const cards: DomainCard[] = []
  const vault: string[] = []
  for (const key of Object.keys(f).filter((k) => k.startsWith('domain_card_name.'))) {
    const name = text(f, key)
    if (!name) continue
    const k = byName(DOMAIN_CARDS, name)
    if (!k) {
      miss('The domain card', name)
      continue
    }
    if (cards.includes(k)) continue
    cards.push(k)
    if (ticked(f, key.replace('_name', '_archived'))) vault.push(k.slug)
  }

  // Story: answers go to the class's questions they were written under.
  const story = (kind: 'background' | 'connection', questions: string[]) => {
    const answers: string[] = []
    const stray: string[] = []
    for (let i = 1; i <= 6; i++) {
      const a = text(f, `${kind}_a_${i}`)
      if (!a) continue
      const q = text(f, `${kind}_q_${i}`)
      const at = questions.findIndex((x) => norm(x) === norm(q))
      if (at >= 0) answers[at] = a
      else stray.push(q ? `${q}\n${a}` : a)
    }
    return { answers: Array.from(answers, (a) => a ?? ''), stray }
  }
  const bg = story('background', cls?.backgroundQuestions ?? [])
  const cn = story('connection', cls?.connections ?? [])
  c.background = bg.answers
  c.connections = cn.answers
  const DETAILS: [string, string][] = [
    ['details_clothes', 'Clothes that are'],
    ['details_eyes', 'Eyes like'],
    ['details_body', 'Body that’s'],
    ['details_color', 'The color of'],
    ['details_attitude', 'Attitude like'],
  ]
  const details = DETAILS.flatMap(([k, label]) => (text(f, k) ? [`${label}: ${text(f, k)}`] : []))
  c.play.notes = [details.join('\n'), ...bg.stray, ...cn.stray, text(f, 'notes')]
    .filter(Boolean)
    .join('\n\n')

  // Play: what is marked now.
  c.play.hp = tally(f, 'hp')
  c.play.stress = tally(f, 'stress')
  c.play.hope = tally(f, 'hope')
  c.play.gold = {
    handfuls: tally(f, 'gold_handful'),
    bags: tally(f, 'gold_bag'),
    chest: ticked(f, 'gold_chest') ? 1 : tally(f, 'gold_chest'),
  }
  c.play.inventory = extra

  // Levels.
  c.play.vault = vault
  const level = Math.min(MAX_LEVEL, Math.max(1, int(f, 'level') ?? 1))
  const traitsNow = Object.fromEntries(TRAITS.map((t) => [t, int(f, t)])) as Record<
    Trait,
    number | null
  >
  const markedNow = TRAITS.filter((t) => ticked(f, `${t}_marked`))
  const built = cls ? rebuild(c, { level, traitsNow, markedNow, exps, cards, f, notes }) : null
  if (built) c = built
  else {
    if (level > 1 && cls)
      notes.push(
        `The sheet’s numbers don’t add up to a level ${level} ${cls.name} by the SRD’s rules, so this is the level 1 build. Take levels 2 to ${level} with Level up.`,
      )
    c.traits = levelOneTraits(traitsNow, markedNow, level)
    if (c.traits.agility === null && Object.values(traitsNow).some((v) => v !== null))
      notes.push('The traits don’t fit the starting spread, so assign them again.')
    const starters = cards.filter((k) => k.level === 1 && cls?.domains.includes(k.domain))
    c.cards = starters.slice(0, START_CARDS).map((k) => k.slug)
    const left = cards.filter((k) => !c.cards.includes(k.slug))
    if (left.length)
      notes.push(`Not placed: ${left.map((k) => k.name).join(', ')}. Take them as you level up.`)
    for (const e of exps.slice(2))
      notes.push(`The Experience “${e.name}” comes with level 2 or later.`)
  }
  c.play.vault = vault.filter((s) =>
    [
      ...c.cards,
      ...c.levels.flatMap((l) => [l.card, ...l.advancements.map((a) => a.card)]),
    ].includes(s),
  )

  if (c.potion === null) notes.push('No starting potion was found: choose one in Gear.')
  if (cls && c.classItem === null) notes.push('No class item was found: choose one in Gear.')
  if (cls?.slug === 'ranger' && c.subclass === 'beastbound')
    notes.push('Set up your companion on the sheet: the PDF has no companion fields.')

  c = clampPlay(upgrade(c))
  check(c, f, notes)
  return { character: { ...c, updatedAt: Date.now() }, notes }
}

/** A level 1 spread for these traits: the sheet's values less what was marked. */
function levelOneTraits(
  now: Record<Trait, number | null>,
  marked: Trait[],
  level: number,
): Character['traits'] {
  const empty = Object.fromEntries(TRAITS.map((t) => [t, null])) as Character['traits']
  if (TRAITS.some((t) => now[t] === null)) return empty
  if (level === 1) {
    const spread = TRAITS.map((t) => now[t] as number)
    const ok = [...spread].sort().join() === [...TRAIT_POOL].sort().join()
    return ok ? (now as Character['traits']) : empty
  }
  for (const s of spreads()) {
    const r = TRAITS.map((t, i) => (now[t] as number) - (s[i] as number))
    if (
      r.every(
        (n, i) => n >= 0 && n <= raisesBy(level) && (!marked.includes(TRAITS[i] as Trait) || n > 0),
      )
    )
      return Object.fromEntries(TRAITS.map((t, i) => [t, s[i]])) as Character['traits']
  }
  return empty
}

/**
 * Levels 2 to `level` worked back from the sheet: the advancements that make
 * its numbers, in an order the rules allow, each level checked as Level up
 * checks it. Null when nothing fits.
 */
function rebuild(
  base: Character,
  {
    level,
    traitsNow,
    markedNow,
    exps,
    cards,
    f,
    notes,
  }: {
    level: number
    traitsNow: Record<Trait, number | null>
    markedNow: Trait[]
    exps: { name: string; value: number }[]
    cards: DomainCard[]
    f: PdfFields
    notes: string[]
  },
): Character | null {
  if (TRAITS.some((t) => traitsNow[t] === null)) return null
  const cls = find.class(base.class)
  if (!cls) return null
  if (exps.length < experiencesAt(level)) return null
  const extraExps = exps.slice(experiencesAt(level))

  // Multiclass: a second subclass card on the sheet.
  const multiSub = byName(SUBCLASSES, text(f, 'subclass_name_2'))
  const multiCls = multiSub ? find.class(multiSub.class) : undefined
  const multiDomain = multiCls
    ? ((multiCls.domains as string[]).find(
        (d) => !cls.domains.includes(d) && cards.some((k) => k.domain === d),
      ) ??
      (multiCls.domains as string[]).find((d) => !cls.domains.includes(d)) ??
      null)
    : null

  // The character with every level taken and no advancements: what levels alone give.
  const empty: LevelUp[] = Array.from({ length: level - 1 }, (_, i) => ({
    ...(isAchievementLevel(i + 2) ? { experience: exps[[2, 5, 8].indexOf(i + 2) + 2]?.name } : {}),
    advancements: [],
    card: null,
  }))
  const shell: Character = { ...base, levels: empty }
  // Clank's Purposeful Design: +1 to one starting Experience, read off whichever is odd.
  const clank = derive({
    ...shell,
    traits: traitsNow as Character['traits'],
  }).ancestryFeatures.some((x) => x.name === 'Purposeful Design')
  const usedExps = exps.slice(0, experiencesAt(level))
  let boosted: number | null = null
  if (clank) {
    const odd = usedExps.reduce((n, e) => n + e.value - 2, 0) % 2 === 1
    if (odd) boosted = usedExps.findIndex((e, i) => i < 2 && e.value >= 3)
    if (boosted === -1) boosted = null
  }
  const d0 = derive({
    ...shell,
    boostedExperience: boosted,
    traits: traitsNow as Character['traits'],
  })

  const stages = [ticked(f, 'subclass_specialization_1'), ticked(f, 'subclass_mastery_1')].filter(
    Boolean,
  ).length
  const prepared = d0.subclassCards[0]?.features.some((x) => x.name === 'Prepared') ? 1 : 0
  const need: Need = {
    traits: Object.fromEntries(TRAITS.map((t) => [t, 0])) as Record<Trait, number>,
    experiences: usedExps.map((e, i) => e.value - 2 - (boosted === i ? 1 : 0)),
    hp: (int(f, 'hp_max') ?? d0.hp?.value ?? 0) - (d0.hp?.value ?? 0),
    stress: (int(f, 'stress_max') ?? d0.stress.value) - d0.stress.value,
    evasion: (int(f, 'evasion') ?? d0.evasion?.value ?? 0) - (d0.evasion?.value ?? 0),
    card: cards.length - START_CARDS - (level - 1) - prepared,
    subclass: stages,
    proficiency: Math.max(0, tally(f, 'proficiency') - d0.proficiency),
    multiclass: multiSub ? 1 : 0,
  }
  // Demiplane may tick fewer Proficiency dots than the level gives; only more counts.
  if (Object.values(need).some((v) => typeof v === 'number' && v < 0)) return null
  if (need.experiences.some((n) => n < 0)) return null
  const otherCost =
    need.experiences.reduce((n, e) => n + e, 0) / 2 +
    need.hp +
    need.stress +
    need.evasion +
    need.card +
    need.subclass +
    2 * need.proficiency +
    2 * need.multiclass
  const traitPicks = 2 * (level - 1) - otherCost
  if (!Number.isInteger(traitPicks) || traitPicks < 0) return null

  const marked = tierOf(level) >= 2 ? markedNow : null
  for (const s of spreads()) {
    const raises = TRAITS.map((t, i) => (traitsNow[t] as number) - (s[i] as number))
    if (raises.some((n) => n < 0 || n > raisesBy(level))) continue
    if (raises.reduce((a, b) => a + b, 0) !== 2 * traitPicks) continue
    if (marked?.some((t) => (raises[TRAITS.indexOf(t)] ?? 0) === 0)) continue
    const plan = schedule(
      level,
      {
        ...need,
        traits: Object.fromEntries(TRAITS.map((t, i) => [t, raises[i]])) as Record<Trait, number>,
      },
      marked,
    )
    if (!plan) continue
    const built = assemble(
      base,
      plan,
      s,
      cards,
      boosted,
      prepared,
      multiSub?.slug ?? null,
      multiDomain,
      exps,
      notes,
    )
    if (built) {
      if (extraExps.length)
        notes.push(
          `More Experiences than level ${level} gives: ${extraExps.map((e) => e.name).join(', ')} left out.`,
        )
      if (multiSub && multiDomain && !cards.some((k) => k.domain === multiDomain))
        notes.push(
          `Multiclass domain “${multiDomain}” is a best guess: change it with Level up if it’s wrong.`,
        )
      return built
    }
  }
  return null
}

/** Put the plan and cards into levels, then replay them through the Level up checks. */
function assemble(
  base: Character,
  plan: Plan,
  spread: number[],
  cards: DomainCard[],
  boosted: number | null,
  prepared: number,
  multiSub: string | null,
  multiDomain: string | null,
  exps: { name: string; value: number }[],
  notes: string[],
): Character | null {
  const cls = find.class(base.class)
  if (!cls) return null
  const multiAt = plan.find((p) => p.picks.some((a) => a.kind === 'multiclass'))?.level ?? 99
  const slots: { level: number; cap: number; multiDomain: string | null; at: string }[] = [
    { level: 1, cap: 1, multiDomain: null, at: 'start' },
    { level: 1, cap: 1, multiDomain: null, at: 'start' },
  ]
  for (const p of plan) {
    const md = p.level >= multiAt ? multiDomain : null
    slots.push({ level: p.level, cap: p.level, multiDomain: md, at: `level:${p.level}` })
    p.picks.forEach((a, i) => {
      if (a.kind === 'card')
        slots.push({
          level: p.level,
          cap: Math.min(p.level, TIER_TOP[a.tier] ?? MAX_LEVEL),
          multiDomain: md,
          at: `adv:${p.level}:${i}`,
        })
    })
  }
  const placed = placeCards(cards, slots, cls.domains as string[], base.play.vault)
  const slotOf = (at: string) => placed[slots.findIndex((s) => s.at === at)]?.slug ?? null
  const left = cards.filter((k) => !placed.includes(k))
  if (left.length > prepared) return null

  let c: Character = {
    ...base,
    traits: Object.fromEntries(TRAITS.map((t, i) => [t, spread[i]])) as Character['traits'],
    boostedExperience: boosted,
    cards: placed.slice(0, 2).flatMap((k) => (k ? [k.slug] : [])),
    levels: [],
  }
  for (const p of plan) {
    const draft: LevelUp = {
      ...(isAchievementLevel(p.level)
        ? { experience: exps[[2, 5, 8].indexOf(p.level) + 2]?.name ?? '' }
        : {}),
      advancements: p.picks.map((a, i) => ({
        ...a,
        ...(a.kind === 'card' ? { card: slotOf(`adv:${p.level}:${i}`) } : {}),
        ...(a.kind === 'multiclass'
          ? {
              multiclass: {
                class: find.subclass(multiSub)?.class ?? null,
                domain: multiDomain,
                subclass: multiSub,
              },
            }
          : {}),
      })),
      card: slotOf(`level:${p.level}`),
    }
    if (levelUpProblems(c, draft).length) return null
    c = applyLevelUp(c, draft)
  }
  if (left.length)
    notes.push(
      `${left.map((k) => k.name).join(', ')}: the extra card from Prepared isn’t tracked on the sheet yet, so it was left out.`,
    )
  if (plan.length)
    notes.push(
      `Levels 2 to ${plan.length + 1} were worked back from the sheet. What each level took fits the rules; the order is a best reading.`,
    )
  return c
}

/** Say where the site's numbers differ from the ones on the PDF. */
function check(c: Character, f: PdfFields, notes: string[]) {
  const d = derive(c)
  const pairs: [string, number | null, number | undefined][] = [
    ['Evasion', int(f, 'evasion'), d.evasion?.value],
    ['Hit Points', int(f, 'hp_max'), d.hp?.value],
    ['Stress', int(f, 'stress_max'), d.stress.value],
    ['Major threshold', int(f, 'majorDamage'), d.major.value],
    ['Severe threshold', int(f, 'severeDamage'), d.severe.value],
  ]
  for (const [label, theirs, ours] of pairs)
    if (theirs !== null && ours !== undefined && theirs !== ours)
      notes.push(`${label} is ${ours} here; Demiplane’s sheet showed ${theirs}.`)
}
