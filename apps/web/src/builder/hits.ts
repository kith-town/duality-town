/**
 * What a hit does to this character (SRD 2.0 p.50): the Armor Slots and the features of
 * their armor, class, ancestry and cards that lower it, what each costs, and what a hit
 * sets off by itself. The prompt in `Vitals.tsx` offers `optionsFor` as chips and reads
 * `settleHit` for the words on its two answers, so what a button says is what it marks.
 *
 * Where the order of two effects matters it is the player's to choose (the SRD's
 * Simultaneous Effects), so a card for Severe damage works beside an Armor Slot.
 */
import { slotsForStress, touched } from './cardCosts'
import type { Character, Derived, Play } from './character'
import { favorOf, spendFavor } from './classPools'
import { lunarOf, picksAfterHit } from './featurePicks'
import { MAX_BONUSES } from './handBonus'
import { isOwn } from './homebrew'
import { heldFeatures } from './party'
import { useKey, usesOf } from './rests'

/** Something the player may use on a hit. */
export type HitOption = {
  key: string
  name: string
  /** What it costs and does, in a few words. */
  gives: string
  /** Its rule holds for one kind of damage only: the player says which it was. */
  kind?: 'physical' | 'magic'
  /** It needs something the sheet can't see: "if conjured". */
  when?: string
  /** Severity steps it takes off. */
  steps?: number
  /** Steps it adds to an Armor Slot marked. */
  slotSteps?: number
  /** Armor Slots it allows beyond the first. */
  slots?: number
  /** Hit Points fewer. */
  fewer?: number
  /** It takes the hit's Hit Points away altogether, at Minor damage only or at any. */
  negates?: 'minor' | 'any'
  /** The Hit Points are marked as this instead. */
  instead?: 'stress' | 'hope'
  /** It works only on the character's last Hit Point. */
  last?: boolean
  stress?: number
  hope?: number
  /** Armor Slots it spends itself, whatever the answer. */
  armor?: number
  clearStress?: number
  gainHope?: number
  /** It works only if a Hit Point is marked. */
  hurt?: boolean
  /** Anything else it changes. */
  pay?: (play: Play) => Partial<Play>
  /** Only one of the options sharing this can be picked. */
  oneOf?: string
  /** A d6 after it: on 3 or lower the card goes to the vault. */
  frail?: string
}

/** More Armor Slots than anyone has. */
const EVERY = 99

/** A feature that takes damage off before it is compared, or acts on the attacker after. */
export type HitNote = { name: string; text: string }

/** A name without the odd hyphens and capitals the SRD's own cards have. */
const plain = (name: string) => name.toLowerCase().replace(/[‐‑]/g, '-').replace(/’/g, "'")

function reader(c: Character, d: Derived) {
  const held = heldFeatures(d)
  const by = new Map(held.map(f => [plain(f.name), f]))
  const used = c.play.used ?? []
  return {
    has: (name: string) => by.has(plain(name)),
    /** How a feature's first limited use is kept; null once it is spent, or not held. */
    ready(name: string): ((play: Play) => Partial<Play>) | null {
      const f = by.get(plain(name))
      if (!f) return null
      const [use] = usesOf(f.owner, f.text)
      if (!use) return () => ({})
      const key = useKey(use.kind, f.owner, 0)
      return used.includes(key) ? null : play => ({ used: [...(play.used ?? []), key] })
    },
    count: (name: string) => {
      const f = by.get(plain(name))
      return f ? (c.play.counters?.[f.owner] ?? 0) : 0
    },
    spendToken: (name: string) => (play: Play) => {
      const owner = by.get(plain(name))?.owner ?? ''
      const counters = play.counters ?? {}
      return { counters: { ...counters, [owner]: Math.max(0, (counters[owner] ?? 0) - 1) } }
    }
  }
}

/** Homebrew that borrows an SRD name keeps its own rules. */
const armorFeature = (d: Derived) => (isOwn(d.armor?.slug) ? undefined : d.armor?.feature?.name)
const armorUse = (d: Derived) => `rest:armor:${d.armor?.slug}#0`

/** What this character can use on a hit of `band` (1 Minor to 4 Massive). */
export function optionsFor(c: Character, d: Derived, band: number): HitOption[] {
  const { has, ready, count, spendToken } = reader(c, d)
  const out: HitOption[] = []
  const armor = armorFeature(d)
  const free = d.armorScore.value - c.play.armor
  const favor = favorOf(c, d)
  const used = c.play.used ?? []

  if (count('Unstoppable') > 0)
    out.push({
      key: 'unstoppable',
      name: 'Unstoppable',
      gives: 'one step lower',
      kind: 'physical',
      steps: 1
    })
  if (has('Iron Will') && free > 1)
    out.push({
      key: 'iron-will',
      name: 'Iron Will',
      gives: '2nd Armor Slot',
      kind: 'physical',
      slots: 1
    })
  if (has('Brace') && free > 1)
    out.push({
      key: 'brace',
      name: 'Brace',
      gives: 'a Stress, one more Armor Slot',
      stress: 1,
      slots: 1
    })
  if (has('I Am Your Shield') && free > 1 && band > 1)
    out.push({
      key: 'your-shield',
      name: 'I Am Your Shield',
      gives: 'as many Armor Slots as it takes',
      when: 'if you stepped in',
      slots: EVERY
    })
  if (has('Shield Aura') && free > 0)
    out.push({
      key: 'shield-aura',
      name: 'Shield Aura',
      gives: 'an Armor Slot takes one step more',
      when: 'if it’s on you',
      slotSteps: 1
    })
  if (has('Get Back Up') && band >= 3)
    out.push({
      key: 'get-back-up',
      name: 'Get Back Up',
      gives: 'a Stress, one step lower',
      steps: 1,
      stress: 1
    })
  if (has('Shrug It Off'))
    out.push({
      key: 'shrug',
      name: 'Shrug It Off',
      gives: 'a Stress, one step lower; a d6 may vault the card',
      steps: 1,
      stress: 1,
      frail: 'shrug-it-off'
    })
  if (has('Conjure Swarm'))
    out.push({
      key: 'beetles',
      name: 'Armored Beetles',
      gives: 'one step lower',
      when: 'if conjured',
      steps: 1
    })
  if (has('Scales') && band >= 3)
    out.push({
      key: 'scales',
      name: 'Scales',
      gives: 'a Stress, 1 HP fewer',
      fewer: 1,
      stress: 1
    })
  if (armor === 'Lined')
    out.push({
      key: 'lined',
      name: 'Lined armor',
      gives: 'a Stress negates Minor damage',
      negates: 'minor',
      oneOf: 'minor',
      stress: 1
    })
  if (has('Thick Skin'))
    out.push({
      key: 'thick-skin',
      name: 'Thick Skin',
      gives: '2 Stress in place of a Minor hit’s HP',
      negates: 'minor',
      oneOf: 'minor',
      stress: 2
    })
  const moon = lunarOf(c.play, ['Lunar Phases'])
  if (has('Lunar Phases') && moon <= 1)
    out.push({
      key: 'new-moon',
      name: 'New moon',
      gives: 'a Hope negates Minor damage',
      ...(moon ? {} : { when: 'if your phase is New' }),
      negates: 'minor',
      oneOf: 'minor',
      hope: 1
    })
  if (has('Enchanted Talisman') && count('Enchanted Talisman') > 0)
    out.push({
      key: 'talisman',
      name: 'Enchanted Talisman',
      gives: 'a token, 1 HP fewer',
      when: 'if you hold it',
      fewer: 1,
      pay: spendToken('Enchanted Talisman')
    })
  if (armor === 'Vitreous' && band >= 3 && free >= 2)
    out.push({
      key: 'vitreous',
      name: 'Vitreous armor',
      gives: '2 Armor Slots negate it; −5 to your thresholds until you repair it',
      negates: 'any',
      oneOf: 'all',
      armor: 2,
      pay: play =>
        (play.bonuses ?? []).length > MAX_BONUSES - 2
          ? {}
          : {
              bonuses: [
                ...(play.bonuses ?? []),
                ...(['major', 'severe'] as const).map(stat => ({
                  id: `vitreous-${stat}-${(play.bonuses ?? []).length}`,
                  stat,
                  value: -5,
                  why: 'Vitreous, until you repair your armor'
                }))
              ]
            }
    })
  // The Void's playtest.
  if (has('Lifeblood Talisman') && band >= 3)
    out.push({
      key: 'lifeblood',
      name: 'Lifeblood Talisman',
      gives: 'two steps lower, and it’s gone',
      when: 'if you hold it',
      steps: 2
    })
  const knight = 'Fourth Circle — Death Knight'
  if (has('Knightly Bulwark') && band >= 3 && count(knight) > 0)
    out.push({
      key: 'bulwark',
      name: 'Knightly Bulwark',
      gives: 'your Death Knight, 1 HP fewer',
      fewer: 1,
      pay: spendToken(knight)
    })
  const spectral = ready('Spectral Form')
  if (has('Spectral Form') && spectral)
    out.push({
      key: 'spectral',
      name: 'Spectral Form',
      gives: 'a Stress in place of your last HP',
      last: true,
      stress: 1,
      pay: spectral
    })
  if (touched(d, 'blood') && band >= 2)
    out.push({ key: 'blood-touched', name: 'Blood-Touched', gives: 'gain a Hope', gainHope: 1 })
  const aegis = ready('Dark Aegis')
  if (aegis && favor?.held)
    out.push({
      key: 'dark-aegis',
      name: 'Dark Aegis',
      gives: 'a Favor in place of the HP',
      negates: 'any',
      oneOf: 'all',
      pay: play => ({ ...spendFavor(play, favor, 1), ...aegis(play) })
    })
  const splendor = touched(d, 'splendor') ? ready('Splendor-touched') : null
  if (splendor)
    for (const instead of ['stress', 'hope'] as const)
      out.push({
        key: `splendor-${instead}`,
        name: 'Splendor-touched',
        gives: `${instead === 'stress' ? 'mark Stress' : 'spend Hope'} in place of the HP`,
        instead,
        oneOf: 'all',
        pay: splendor
      })
  if (armor === 'Impenetrable' && !used.includes(armorUse(d)))
    out.push({
      key: 'impenetrable',
      name: 'Impenetrable armor',
      gives: 'a Stress in place of your last HP',
      last: true,
      stress: 1,
      pay: play => ({ used: [...(play.used ?? []), armorUse(d)] })
    })
  if (has('Not Done Yet') && band >= 3)
    out.push(
      {
        key: 'not-done-hope',
        name: 'Not Done Yet',
        gives: 'gain a Hope',
        gainHope: 1,
        oneOf: 'not-done'
      },
      {
        key: 'not-done-stress',
        name: 'Not Done Yet',
        gives: 'clear a Stress',
        clearStress: 1,
        oneOf: 'not-done'
      }
    )
  if (has('Rise Up'))
    out.push({
      key: 'rise-up',
      name: 'Rise Up',
      gives: 'clear a Stress if you mark HP',
      when: 'if it was an attack',
      hurt: true,
      clearStress: 1
    })
  return out
}

/** Why an option can't be used now, or null. */
export function blockedBy(c: Character, d: Derived, o: HitOption, picked: HitOption[]) {
  const others = picked.filter(x => x.key !== o.key && !(o.oneOf && x.oneOf === o.oneOf))
  const sum = (k: 'stress' | 'hope' | 'armor') => others.reduce((n, x) => n + (x[k] ?? 0), 0)
  const over = c.play.stress + sum('stress') + (o.stress ?? 0) - d.stress.value
  // Past the last Stress, Gracetouched marks the Armor Slots the options leave.
  const slots = slotsForStress(c.play, d)
  if ((o.stress || (o.armor && slots)) && over > Math.max(0, slots - sum('armor') - (o.armor ?? 0)))
    return slots
      ? 'Not enough Stress or Armor Slots left to mark'
      : 'Not enough Stress left to mark'
  if (o.hope && sum('hope') + o.hope > c.play.hope) return 'Not enough Hope'
  return null
}

export type Hit = {
  /** What the hit ends as, 0 to 4. */
  severity: number
  hp: number
  armor: number
  stress: number
  hope: number
  patch: Partial<Play>
  /** What the toast adds: a die that sent a card to the vault. */
  lines: string[]
}

/**
 * The hit with an Armor Slot (`slot`) or without, and the options picked. `d6` rolls the dice
 * a commit needs; without it (for the words on a button) none are rolled.
 */
export function settleHit(
  c: Character,
  d: Derived,
  band: number,
  slot: boolean,
  picked: HitOption[],
  d6?: () => number
): Hit {
  // An option that does nothing on this hit has no Armor Slot kept back for its Stress.
  const { uses } = settle(c, d, band, slot, picked)
  const paid = slotsForStress(c.play, d) ? picked.filter(o => !o.stress || uses.has(o.key)) : picked
  return settle(c, d, band, slot, paid, d6).hit
}

function settle(
  c: Character,
  d: Derived,
  band: number,
  slot: boolean,
  picked: HitOption[],
  d6?: () => number
): { hit: Hit; uses: Set<string> } {
  const { has } = reader(c, d)
  const feature = armorFeature(d)
  const lines: string[] = []
  const total = (k: 'steps' | 'fewer' | 'slotSteps' | 'slots' | 'armor') =>
    picked.reduce((n, o) => n + (o[k] ?? 0), 0)
  const spentByCards = total('armor')
  const stressLeft = Math.max(0, d.stress.value - c.play.stress)
  const swappable = slotsForStress(c.play, d)
  // Slots Gracetouched marks for the options' Stress are kept back: a picked option is paid first.
  const keep = Math.min(
    swappable,
    Math.max(0, picked.reduce((n, o) => n + (o.stress ?? 0), 0) - stressLeft)
  )
  const free = Math.max(0, d.armorScore.value - c.play.armor - spentByCards - keep)

  // Armor Slots first: as many as are allowed, left and of use.
  let severity = Math.max(0, band - total('steps'))
  const each = (feature === 'Fortified' ? 2 : 1) + total('slotSteps')
  // No more than the hit needs as the button said it: a slot spared for less never adds another.
  const allowed = slot ? Math.min(free, 1 + total('slots'), Math.ceil(severity / each)) : 0
  let armor = 0
  /** Slots marked, and those Unyielding Armor spared. */
  let took = 0
  for (; took < allowed && severity > 0; took++) {
    // Unyielding Armor: a 6 spares the slot, for one step.
    const spared =
      d6 && has('Unyielding Armor') && Array.from({ length: d.proficiency }, d6).some(n => n === 6)
    if (spared) lines.push('Unyielding Armor: a 6, no slot marked')
    else armor += 1
    severity = Math.max(0, severity - (spared ? 1 : each))
  }

  const uses = new Set<string>()
  const use = (o: HitOption) => uses.add(o.key)
  let hp = severity
  for (const o of picked) {
    // More from each slot needs a slot; more slots, a second one.
    if (o.steps || o.armor || (o.slotSteps && took > 0) || (o.slots && took > 1)) use(o)
    if (o.fewer && hp > 0) {
      hp = Math.max(0, hp - o.fewer)
      use(o)
    }
  }
  for (const o of picked)
    if ((o.negates === 'any' && hp > 0) || (o.negates === 'minor' && severity === 1 && hp > 0)) {
      hp = 0
      severity = 0
      use(o)
    }

  const hpMax = d.hp?.value ?? 0
  let stress = 0
  let hope = 0
  /** What the options in use cost so far. */
  const costs = (k: 'stress' | 'hope') =>
    picked.reduce((n, o) => n + (uses.has(o.key) ? (o[k] ?? 0) : 0), 0)
  const swap = picked.find(o => o.instead)
  if (swap && hp > 0) {
    const room =
      swap.instead === 'hope'
        ? c.play.hope - costs('hope')
        : d.stress.value - c.play.stress - costs('stress')
    if (hp <= room) {
      if (swap.instead === 'hope') hope += hp
      else stress += hp
      hp = 0
      use(swap)
    }
  }
  const last = picked.find(o => o.last)
  if (last && hp > 0 && c.play.hp + hp >= hpMax && c.play.hp < hpMax) {
    hp = hpMax - 1 - c.play.hp
    use(last)
  }
  for (const o of picked) if ((o.clearStress && !o.hurt) || o.gainHope || (o.hurt && hp > 0)) use(o)

  const live = picked.filter(o => uses.has(o.key))
  stress += costs('stress')
  hope += costs('hope')

  // What the armor asks for by itself.
  const forHit = armor + (live.some(o => o.armor) ? spentByCards : 0)
  // Gracetouched: Stress past the last slot is marked on the armor.
  const swapped = Math.min(Math.max(0, stress - stressLeft), Math.max(0, swappable - forHit))
  stress -= swapped
  if (swapped) lines.push('Gracetouched')
  const marked = forHit + swapped
  const owed = (feature === 'Painful' ? marked : 0) + (feature === 'Bulky' && severity >= 3 ? 1 : 0)
  if (feature === 'Painful' && marked) lines.push('Painful armor')
  if (feature === 'Bulky' && severity >= 3) lines.push('Bulky armor')
  const room = Math.max(0, d.stress.value - c.play.stress - stress)
  stress += Math.min(owed, room)
  // Stress that must be marked and can't be is one Hit Point (SRD p.40).
  if (owed > room) hp += 1
  const gained =
    live.reduce((n, o) => n + (o.gainHope ?? 0), 0) + (feature === 'Divine' ? marked : 0)
  const cleared = live.reduce((n, o) => n + (o.clearStress ?? 0), 0)

  let play: Play = c.play
  const add = (patch: Partial<Play>) => {
    play = { ...play, ...patch }
  }
  for (const o of live) if (o.pay) add(o.pay(play))
  for (const o of live)
    if (o.frail && d6) {
      const n = d6()
      const goes = n <= 3
      lines.push(`${o.name}: rolled ${n}, ${goes ? 'the card goes to your vault' : 'you keep it'}`)
      if (goes) add({ vault: [...play.vault, o.frail] })
    }
  // Valor-touched: Hit Points marked with no Armor Slot clear one.
  const mends = hp > 0 && marked === 0 && c.play.armor > 0 && touched(d, 'valor')
  if (mends) lines.push('Valor-touched')
  // Severe damage drops a Martial Artist out of a stance (SRD p.13).
  if (severity >= 3 && d.stance) add({ stance: null })
  add(picksAfterHit(play, severity))
  add({
    hp: Math.min(hpMax, c.play.hp + hp),
    armor: c.play.armor + marked - (mends ? 1 : 0),
    stress: Math.max(0, c.play.stress + stress - cleared),
    hope: Math.min(d.hopeMax, c.play.hope - hope + gained)
  })
  const patch = Object.fromEntries(
    Object.entries(play).filter(([k, v]) => v !== c.play[k as keyof Play])
  ) as Partial<Play>
  return { hit: { severity, hp, armor: marked, stress, hope, patch, lines }, uses }
}

const list = (parts: string[]) =>
  parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`

const slots = (n: number) => `${n} Armor ${n === 1 ? 'Slot' : 'Slots'}`

/** An answer's words: "Mark 2 Hit Points", "Use 1 Armor Slot, mark 1 Hit Point", "Use 2 Armor Slots, mark 1 Stress: no Hit Points". */
export function sayHit(hit: Hit): string {
  const marks = [
    ...(hit.hp ? [`${hit.hp} ${hit.hp === 1 ? 'Hit Point' : 'Hit Points'}`] : []),
    ...(hit.stress ? [`${hit.stress} Stress`] : [])
  ]
  const parts = [
    ...(hit.armor ? [`use ${slots(hit.armor)}`] : []),
    ...(marks.length ? [`mark ${list(marks)}`] : []),
    ...(hit.hope ? [`spend ${hit.hope} Hope`] : [])
  ].join(', ')
  if (!parts) return 'No Hit Points to mark'
  return `${parts[0]?.toUpperCase()}${parts.slice(1)}${hit.hp ? '' : ': no Hit Points'}`
}

/** Under an answer: how much of what it marks is marked already. */
export function hitFacts(c: Character, d: Derived, hit: Hit): string {
  return [
    ...(hit.armor ? [`${c.play.armor} of ${slots(d.armorScore.value)} used`] : []),
    ...(hit.hp && !hit.armor ? [`${c.play.hp} of ${d.hp?.value ?? 0} marked`] : []),
    ...(hit.stress ? [stressFact(c, d)] : []),
    ...(hit.hope ? [`you hold ${c.play.hope}`] : [])
  ].join(', ')
}

/** How much Stress is marked, for what costs more of it. */
export const stressFact = (c: Character, d: Derived) =>
  `${c.play.stress} of ${d.stress.value} Stress marked`

/** What takes damage off before the player compares it with the thresholds. */
const BEFORE: Record<string, string> = {
  'Increased Fortitude': '3 Hope halve physical damage',
  'Damage Sink': 'a Favor halves it',
  'Rune Ward': 'a Hope takes off 1d8, for whoever holds the ward',
  'Thorn Skin': 'each token takes off a d6',
  'Dark Army': 'each token takes off a d8',
  'Zone of Protection': 'inside it, take off the die’s value',
  'Arcane Reflection': 'any number of Hope as d6s against magic: a 6 reflects it',
  'Prayer Dice': 'a spent die takes off its value'
}
/** What a hit sets off after. */
const AFTER: Record<string, string> = {
  Revenge: '2 Stress: an attacker in Melee marks a Hit Point',
  'Deadly Vengeance': 'a Favor: a Patron Die for each HP, 4 or more marks one on the attacker',
  'Otherworldly Ire': 'any number of Favor: Patron Dice against those nearby',
  'Never Upstaged': 'a Stress: a token for each HP you marked',
  Spellcharge: 'magic damage: a token for each HP you marked',
  'Arcane Charge': 'magic damage: you are Charged',
  'Wolf Form': 'a Stress: enter your Wolf Form if you marked HP',
  'Power Through Pain': 'a token for each HP you marked',
  'Scabrous Adamance': 'clear an Armor Slot if an attack marked 2 or more HP'
}
const ARMOR_AFTER: Record<string, string> = {
  Burning: 'an attacker in Melee marks a Stress',
  Accursed: 'if you marked HP, a d4: on a 4 the attacker marks as much Stress'
}

const LIMITED = ['Damage Sink', 'Otherworldly Ire']

export function notesFor(c: Character, d: Derived): { before: HitNote[]; after: HitNote[] } {
  const { has, ready, count } = reader(c, d)
  const tokens = ['Thorn Skin', 'Dark Army', 'Zone of Protection']
  const holds = (name: string) =>
    has(name) &&
    (!tokens.includes(name) || count(name) > 0) &&
    (!LIMITED.includes(name) || !!ready(name)) &&
    (name !== 'Prayer Dice' || !!c.play.prayer?.length)
  const pick = (from: Record<string, string>) =>
    Object.entries(from).flatMap(([name, text]) => (holds(name) ? [{ name, text }] : []))
  const parry = [d.primary, d.secondary].some(w => w?.feature?.name === 'Parry')
  const feature = armorFeature(d) ?? ''
  const own = ARMOR_AFTER[feature]
  return {
    before: [
      ...pick(BEFORE),
      ...(parry ? [{ name: 'Parry', text: 'roll the weapon’s dice: matching ones cancel' }] : [])
    ],
    after: [...pick(AFTER), ...(own ? [{ name: `${feature} armor`, text: own }] : [])]
  }
}

/** Armor that a slot can't be marked on, for one kind of damage. */
export const slotKind = (d: Derived): 'physical' | 'magic' | null =>
  armorFeature(d) === 'Physical' ? 'physical' : armorFeature(d) === 'Magic' ? 'magic' : null
