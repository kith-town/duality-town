/**
 * The dice and tokens a class, subclass, transformation or card keeps, and what
 * they do to a roll: Favor, Slayer Dice, Rally Dice, Prayer Dice, Sigil dice,
 * the Wild Surge Die, Wolf Form and Patron's Fury (SRD 2.0 p.10, 24-28, 45).
 *
 * Counts live in `play.counters` under the card that carries them, so a mark,
 * its Undo and the campaign's copy all see them; Prayer Dice, whose faces
 * matter, live in `play.prayer`.
 */
import { MAX_FOCUS } from './abilities'
import { type Character, type Derived, MAX_FEED, type Play, type Trait } from './character'
import { entitiesIn } from './circles'
import { picksAfterRest } from './featurePicks'
import { type Ally, heldFeatures, RALLY_USE, ralliesFor } from './party'
import type { Advantage, Extra } from './rolls'

export const MAX_FAVOR = 6
export const START_FAVOR = 3

/** Where Martial Preparation's die is kept by someone who is not the Slayer. */
export const TRAINED = 'martial:Slayer Die'

const ownerOf = (d: Derived, name: string) => heldFeatures(d).find(f => f.name === name)?.owner

type Sheet = Pick<Character, 'play'>
const count = (c: Sheet, key: string, start = 0) => c.play.counters?.[key] ?? start
const setCount = (play: Play, key: string, n: number): Partial<Play> => ({
  counters: { ...(play.counters ?? {}), [key]: Math.max(0, n) }
})

export type Pool = { key: string; held: number; max: number }

/** A Warlock's Favor, or null. */
export function favorOf(c: Sheet, d: Derived): Pool | null {
  const key = ownerOf(d, 'Favor')
  return key ? { key, held: Math.min(MAX_FAVOR, count(c, key, START_FAVOR)), max: MAX_FAVOR } : null
}

/** The Favor left after a feature spends `n`. */
export const spendFavor = (play: Play, favor: Pool, n: number) =>
  setCount(play, favor.key, favor.held - n)

/** A Martial Artist's Focus, or null. */
export function focusOf(c: Sheet, d: Derived): Pool | null {
  const key = ownerOf(d, 'Stance Fighter')
  return key ? { key, held: Math.min(MAX_FOCUS, count(c, key)), max: MAX_FOCUS } : null
}

/** The marks after a pool holds `n`. */
export const holdPool = (play: Play, pool: Pool, n: number) => setCount(play, pool.key, n)

/** The Slayer's pool, or the dice Martial Preparation gave anyone else; null with neither. */
export function slayerOf(c: Sheet, d: Derived): (Pool & { trained?: boolean }) | null {
  const key = ownerOf(d, 'Slayer')
  if (key) return { key, held: Math.min(d.proficiency, count(c, key)), max: d.proficiency }
  const held = count(c, TRAINED)
  return held ? { key: TRAINED, held, max: held, trained: true } : null
}

/** d6, and d8 from level 5 (SRD p.26). */
export const patronDie = (d: Derived) => (d.level >= 5 ? 8 : 6)

/* ------------------------------------------------------------- spending ---- */

/** Dice a player may add to a roll by spending them. */
export type Boost = {
  key: string
  name: string
  sides: number
  /** How many can be spent on one roll. */
  most: number
  /** All of them go at once: the Sigil's. */
  all?: boolean
  on: { action?: boolean; reaction?: boolean; damage?: boolean }
  /** Only on a roll that attacks. */
  attack?: boolean
  /** It adds a Proficiency to the attack rather than dice of its own: the Honed stance. */
  proficiency?: boolean
  /** Costs nothing: the player says whether its condition holds. */
  free?: boolean
  /** Whose they are, when not the character's own. */
  who?: string
  title: string
  /** The marks after spending `n`. */
  pay: (play: Play, n: number) => Partial<Play>
}

export function boostsFor(c: Character, d: Derived, allies: Ally[]): Boost[] {
  const out: Boost[] = []
  const drain = (key: string, held: number) => (play: Play, n: number) =>
    setCount(play, key, held - n)
  const favor = favorOf(c, d)
  if (favor?.held)
    out.push({
      key: 'patron',
      name: 'Patron Die',
      sides: patronDie(d),
      most: 1,
      on: { action: true },
      title:
        'Before making an action roll that relates to your patron’s sphere of influence, you can spend a Favor to call upon their aid, rolling your Patron Die and adding its result to the total.',
      pay: drain(favor.key, favor.held)
    })
  const focus = d.stance?.slug === 'honed' ? focusOf(c, d) : null
  if (focus?.held)
    out.push({
      key: 'honed',
      name: 'Honed: a Focus, +1 Proficiency',
      sides: 0,
      most: 1,
      on: { action: true, damage: true },
      attack: true,
      proficiency: true,
      title:
        'Spend a Focus before you make an attack roll to gain a +1 bonus to your Proficiency for that attack.',
      pay: drain(focus.key, focus.held)
    })
  const slayer = slayerOf(c, d)
  // Someone who becomes the Slayer keeps the dice Martial Preparation gave them before.
  const kept = slayer && !slayer.trained ? count(c, TRAINED) : 0
  for (const p of [slayer, kept ? { key: TRAINED, held: kept, trained: true } : null])
    if (p?.held)
      out.push({
        key: p.trained ? 'trained' : 'slayer',
        name: `${p.trained ? 'Training ' : ''}Slayer ${p.held > 1 ? 'Dice' : 'Die'}`,
        sides: 6,
        most: p.held,
        on: { action: true, damage: true },
        attack: true,
        title: p.trained
          ? 'A PC with a Slayer Die can spend it to roll the die and add the result to an attack or damage roll of their choice.'
          : 'When you make an attack roll or damage roll, you can spend any number of these Slayer Dice, rolling them and adding their result to the roll.',
        pay: drain(p.key, p.held)
      })
  const sigil = d.loadout.find(k => k.slug === 'sigil-of-retribution')
  const marked = sigil ? Math.min(d.level, count(c, `card:${sigil.slug}`)) : 0
  if (sigil && marked)
    out.push({
      key: 'sigil',
      name: 'Sigil of Retribution',
      sides: 8,
      most: marked,
      all: true,
      on: { damage: true },
      attack: true,
      title:
        'When you successfully attack the marked adversary, roll the dice on this card and add the total to your damage roll, then clear the dice.',
      pay: play => setCount(play, `card:${sigil.slug}`, 0)
    })
  // The Void's playtest: a token a die, an Angel for its strike, a Death Knight that stays.
  const pain = d.loadout.find(k => k.slug === 'power-through-pain')
  const tokens = pain ? count(c, `card:${pain.slug}`) : 0
  if (pain && tokens)
    out.push({
      key: 'pain',
      name: pain.name,
      sides: 6,
      most: tokens,
      on: { damage: true },
      attack: true,
      title:
        'On a successful attack, you can spend any number of tokens from this card to gain a 1d6 damage bonus on the attack for each token spent.',
      pay: drain(`card:${pain.slug}`, tokens)
    })
  const angel = ownerOf(d, 'Second Circle — Angel')
  const angels = angel ? count(c, angel) : 0
  const greater = !!ownerOf(d, 'Divine Commander') && !!entitiesIn(c.play.counters, 'Archangel')
  if (angel && angels)
    out.push({
      key: 'angel',
      name: 'Hopeful Strike',
      sides: greater ? 12 : 10,
      most: 1,
      on: { damage: true },
      attack: true,
      title: greater
        ? 'When you succeed with Hope on an attack roll, you can command one Angel to deal an extra 1d10 magic damage to the target. The Angel then disappears. While you have any Archangels summoned, the extra damage of your Hopeful Strike is 1d12 instead of 1d10.'
        : 'When you succeed with Hope on an attack roll, you can command one Angel to deal an extra 1d10 magic damage to the target. The Angel then disappears.',
      pay: drain(angel, angels)
    })
  if (ownerOf(d, 'Deathly Warrior') && entitiesIn(c.play.counters, 'Death Knight'))
    out.push({
      key: 'knight',
      name: 'Deathly Warrior',
      sides: 12,
      most: 2,
      all: true,
      free: true,
      on: { damage: true },
      attack: true,
      title:
        'When you succeed on an attack roll with Hope, you can instead succeed with Fear, causing your Death Knight to rush your target, add 2d12 to the attack’s damage, and then return to you.',
      pay: () => ({})
    })
  // As many dice as the tier, on an attack's damage, while the condition holds (SRD p.22, p.9).
  for (const [name, sides, title] of [
    [
      'Sneak Attack',
      6,
      'When you succeed on an attack while Cloaked or while an ally is within Melee range of your target, add a number of d6s equal to your tier to your damage roll.'
    ],
    [
      'Marked for Death',
      4,
      'When you deal damage to a target you’ve Marked for Death, add a number of d4s equal to your tier to the damage roll.'
    ],
    [
      'Crimson Rite',
      4,
      'When you succeed on an attack with the enchanted weapon, it deals an extra 1d4 magic damage. This extra damage increases to 2d4 at level 2, 3d4 at level 5, and 4d4 at level 8.'
    ]
  ] as const)
    if (ownerOf(d, name))
      out.push({
        key: name,
        name,
        sides,
        most: d.tier,
        all: true,
        free: true,
        on: { damage: true },
        attack: true,
        title,
        pay: () => ({})
      })
  for (const r of ralliesFor(c, d, allies))
    out.push({
      key: `rally:${r.from}`,
      name: 'Rally Die',
      sides: r.sides,
      most: 1,
      on: { action: true, reaction: true, damage: true },
      who: r.name,
      title:
        'A PC can spend their Rally Die to roll it, adding the result to their action roll, reaction roll, damage roll.',
      pay: play => ({ used: [...(play.used ?? []), RALLY_USE(r.from)] })
    })
  return out
}

/** The marks after paying for every boost picked. */
export function payAll(play: Play, boosts: Boost[], picked: Record<string, number>): Partial<Play> {
  let now = play
  let patch: Partial<Play> = {}
  for (const b of boosts) {
    const n = picked[b.key] ?? 0
    if (!n) continue
    const paid = b.pay(now, n)
    patch = { ...patch, ...paid }
    now = { ...now, ...paid }
  }
  return patch
}

/* ------------------------------------------------------ while it is on ---- */

/** Something switched on that changes every roll until it ends. */
export type Form = 'Wolf Form' | 'Patron’s Fury' | 'Hybrid Form'

/** Where a form is kept, and whether it is on; null when the character has none. */
export function formOf(c: Sheet, d: Derived, form: Form): { key: string; on: boolean } | null {
  const key = ownerOf(d, form)
  return key ? { key, on: count(c, key) > 0 } : null
}

export const switchForm = (play: Play, key: string, on: boolean) => setCount(play, key, on ? 1 : 0)

const SURGE = 'card:wild-surge'
/** The Wild Surge Die's face: 0 while it is not active. */
export const surgeOf = (c: Sheet, d: Derived) =>
  d.loadout.some(k => k.slug === 'wild-surge') ? Math.min(6, count(c, SURGE)) : 0

/** Hybrid Form's die, in The Void's playtest: larger with each of the Order of the Lycan's cards. */
const hybridDie = (d: Derived) =>
  ownerOf(d, 'Apex Hunter') ? 8 : ownerOf(d, 'Feral Empowerment') ? 6 : 4

/** Dice added without spending anything: Wolf Form's d10, Patron's Fury, Hybrid Form's die. */
export function standingDice(c: Sheet, d: Derived, on: 'action' | 'attack' | 'damage'): Extra[] {
  const hybrid = formOf(c, d, 'Hybrid Form')?.on
    ? [{ name: 'Hybrid Form', count: 1, sides: hybridDie(d) }]
    : []
  // Any other action roll: only Hybrid Form adds to those.
  if (on === 'action') return hybrid
  return [
    ...hybrid,
    ...(formOf(c, d, 'Wolf Form')?.on ? [{ name: 'Wolf Form', count: 1, sides: 10 }] : []),
    ...(on === 'damage' && formOf(c, d, 'Patron’s Fury')?.on
      ? [{ name: 'Patron’s Fury', count: d.tier, sides: patronDie(d) }]
      : [])
  ]
}

/** A Vampire with no Feed tokens rolls with disadvantage (SRD p.45). */
export const starved = (c: Sheet, d: Derived) =>
  d.transformation?.slug === 'vampire' && Math.min(MAX_FEED, c.play.feed ?? 0) === 0

/** The advantage a roll is made with: a starved Vampire's disadvantage cancels an advantage. */
export const netAdvantage = (picked: Advantage, hungry: boolean): Advantage =>
  !hungry ? picked : picked === 'advantage' ? null : 'disadvantage'

/** Marks a Stress, or a Hit Point when every Stress is marked (SRD p.40). */
function strain(play: Play, d: Derived, why: string): { patch: Partial<Play>; line: string } {
  if (play.stress < d.stress.value)
    return { patch: { stress: play.stress + 1 }, line: `${why}: marked a Stress` }
  return {
    patch: { hp: Math.min(d.hp?.value ?? play.hp + 1, play.hp + 1) },
    line: `${why}: every Stress is marked, so marked a Hit Point`
  }
}

/** Hybrid Form, by its key, when a Hope gained marked a Stress in it, and whether that ended it. */
export type Strained = { key: string; ended: boolean }

/** What an action roll sets off afterwards: the Wild Surge Die turns up, Wolf Form strains. */
export function afterAction(
  c: Sheet,
  d: Derived,
  play: Play,
  outcome: 'critical' | 'hope' | 'fear',
  /** The Hope the roll gave: none when it was full. */
  gained: number
): { patch: Partial<Play>; lines: string[]; strained?: Strained } {
  let patch: Partial<Play> = {}
  const lines: string[] = []
  const add = (more: Partial<Play>) => {
    patch = { ...patch, ...more }
  }
  const surge = surgeOf(c, d)
  if (surge > 0) {
    add(setCount({ ...play, ...patch }, SURGE, surge < 6 ? surge + 1 : 0))
    if (surge < 6) lines.push(`Wild Surge Die turned to ${surge + 1}`)
    else {
      const s = strain({ ...play, ...patch }, d, 'Wild Surge ended')
      add(s.patch)
      lines.push(s.line)
    }
  }
  if (outcome !== 'fear' && formOf(c, d, 'Wolf Form')?.on) {
    const s = strain({ ...play, ...patch }, d, 'Wolf Form, a roll with Hope')
    add(s.patch)
    lines.push(s.line)
  }
  // The Beast Within: the Stress comes with a Hope gained, and the last one ends the form.
  const hybrid = formOf(c, d, 'Hybrid Form')
  if (gained && hybrid?.on) {
    const s = strain({ ...play, ...patch }, d, 'Hybrid Form, a Hope gained')
    add(s.patch)
    lines.push(s.line)
    const ended = (s.patch.stress ?? 0) >= d.stress.value
    return { patch, lines, strained: { key: hybrid.key, ended } }
  }
  return { patch, lines }
}

/** Hybrid Form ends once every Stress is marked; `marks` as the sheet takes them. */
export function dropHybrid(c: Sheet, d: Derived, marks: Partial<Play>): Partial<Play> {
  const play = { ...c.play, ...marks }
  const form = formOf({ play }, d, 'Hybrid Form')
  return form?.on && play.stress >= d.stress.value
    ? { ...marks, ...setCount(play, form.key, 0) }
    : marks
}

/** The Unstoppable Die's face, added to damage (SRD p.19): 0 while it is off. */
export function unstoppableOf(c: Sheet, d: Derived): Pool | null {
  const key = ownerOf(d, 'Unstoppable')
  const max = d.level >= 5 ? 6 : 4
  return key ? { key, held: Math.min(max, count(c, key)), max } : null
}

/** What the Unstoppable Die keeps off a Guardian (SRD p.19). */
const BARRED = ['Restrained', 'Vulnerable']

/** Whether a condition can't be on this character now. */
export const barredFrom = (c: Sheet, d: Derived, name: string) =>
  (BARRED.includes(name) && !!unstoppableOf(c, d)?.held) ||
  // Order of the Specter, in The Void's playtest: only a full Stress makes them Vulnerable.
  (name === 'Vulnerable' && !!ownerOf(d, 'Horror Honed') && c.play.stress < d.stress.value)

/** The conditions in force: those marked, and Vulnerable while every Stress is (SRD p.40). */
export function conditionsOf(c: Sheet, d: Derived): string[] {
  const full = d.stress.value > 0 && c.play.stress >= d.stress.value
  return [...new Set([...c.play.conditions, ...(full ? ['Vulnerable'] : [])])].filter(
    name => !barredFrom(c, d, name)
  )
}

/** After damage that marked a Hit Point: the die goes up one, and past its highest it ends. */
export const raiseUnstoppable = (play: Play, die: Pool) =>
  setCount(play, die.key, die.held >= die.max ? 0 : die.held + 1)

/** A Wizard's Strange Patterns: the roll shows their number on a Duality Die, either one. */
export function patternHit(c: Sheet, d: Derived, r: { hope: number; fear: number }) {
  const key = ownerOf(d, 'Strange Patterns')
  const number = key ? count(c, key, 1) : 0
  return number > 0 && (r.hope === number || r.fear === number) ? number : null
}

/* ------------------------------------------- a Hope taken as something else ---- */

/** What a roll with Hope may give in place of the Hope: a Favor, or a Slayer Die. */
export function insteadOfHope(c: Sheet, d: Derived): (Pool & { gain: string; when: string })[] {
  const favor = favorOf(c, d)
  const slayer = slayerOf(c, d)
  return [
    ...(favor && favor.held < favor.max
      ? [
          {
            ...favor,
            gain: 'a Favor',
            when: 'When you succeed on an action roll with Hope, you can choose to gain a Favor instead of a Hope.'
          }
        ]
      : []),
    ...(slayer && !slayer.trained && slayer.held < slayer.max
      ? [
          {
            ...slayer,
            gain: 'a Slayer Die',
            when: 'On a roll with Hope, you can place a d6 on this card instead of gaining a Hope, adding the die to the pool.'
          }
        ]
      : [])
  ]
}

/** The Hope was never gained, so neither was The Beast Within's Stress (`strained`). */
export const takeInstead = (
  play: Play,
  pool: Pool,
  hopeGained: number,
  strained: Strained | null = null
): Partial<Play> => {
  const back = strained
    ? {
        stress: Math.max(0, play.stress - 1),
        ...(strained.ended ? setCount(play, strained.key, 1) : {})
      }
    : {}
  return {
    hope: Math.max(0, play.hope - hopeGained),
    ...back,
    ...setCount({ ...play, ...back }, pool.key, pool.held + 1)
  }
}

/* ----------------------------------------------------------- Prayer Dice ---- */

/** How many Prayer Dice a Seraph rolls: that subclass's own Spellcast trait (SRD p.24). */
export function prayerCount(d: Derived): number | null {
  if (!ownerOf(d, 'Prayer Dice')) return null
  const own = d.cls?.classFeatures.some(f => f.name === 'Prayer Dice')
  const trait = (own ? d.subclass : d.multi?.subclass)?.spellcastTrait as Trait | null | undefined
  const stat = trait ? d.traits[trait] : null
  // Gifted adds to the rolls a trait makes, not to the trait.
  return stat ? Math.max(0, stat.value - d.rollBonus) : 0
}

/** The Prayer Dice as a session starts: Devout rolls one more and drops the lowest. */
export function rollPrayer(d: Derived, d4: () => number): number[] | null {
  const n = prayerCount(d)
  if (n === null) return null
  if (n === 0) return []
  const devout = !!ownerOf(d, 'Devout')
  const rolled = Array.from({ length: n + (devout ? 1 : 0) }, d4)
  if (devout) rolled.splice(rolled.indexOf(Math.min(...rolled)), 1)
  return rolled
}

/* ---------------------------------------------------- rests and sessions ---- */

/** What a rest ends: the Wild Surge (marking a Stress), Wolf Form, Patron's Fury, Unstoppable, a stance. */
export function endAtRest(c: Sheet, d: Derived): { patch: Partial<Play>; lines: string[] } {
  const lines: string[] = []
  let play = c.play
  let patch: Partial<Play> = {}
  const add = (more: Partial<Play>) => {
    patch = { ...patch, ...more }
    play = { ...play, ...more }
  }
  // Set aside at the rest itself, the card still drops the form.
  const surging = [...d.loadout, ...d.vault].some(k => k.slug === 'wild-surge')
  if (surging && count(c, SURGE) > 0) {
    add(setCount(play, SURGE, 0))
    const s = strain(play, d, 'Wild Surge ended')
    add(s.patch)
    lines.push(s.line)
  }
  for (const name of ['Wolf Form', 'Patron’s Fury', 'Hybrid Form'] as const) {
    const form = formOf(c, d, name)
    if (!form?.on) continue
    add(setCount(play, form.key, 0))
    lines.push(`${name} ended`)
  }
  // The scene is over (SRD p.19).
  const die = unstoppableOf(c, d)
  if (die?.held) {
    add(setCount(play, die.key, 0))
    lines.push('Unstoppable ended')
  }
  if (d.stance) {
    add({ stance: null })
    lines.push(`Dropped out of ${d.stance.name} stance`)
  }
  const over = picksAfterRest(c.play)
  add(over.patch)
  lines.push(...over.lines)
  return { patch, lines }
}

/** Tribute (SRD p.26): Favor equal to the Spellcast trait, up to 6. */
export function payTribute(
  play: Play,
  favor: Pool,
  trait: number
): { patch: Partial<Play>; gained: number } {
  const held = play.counters?.[favor.key] ?? favor.held
  const gained = Math.max(0, Math.min(trait, MAX_FAVOR - held))
  return { patch: setCount(play, favor.key, held + gained), gained }
}

/** Martial Preparation's die: into the Slayer's pool if it has room, or kept by anyone else. */
export function trainSlayer(
  play: Play,
  pool: Pool | null
): { patch: Partial<Play>; full: boolean } {
  const key = pool?.key ?? TRAINED
  const held = play.counters?.[key] ?? 0
  const full = key !== TRAINED && !!pool && held >= pool.max
  return { patch: full ? {} : setCount(play, key, held + 1), full }
}

/** A session's end: the Slayer's unspent dice each become a Hope. */
export function endSession(c: Sheet, d: Derived): { patch: Partial<Play>; hope: number } {
  const pool = slayerOf(c, d)
  if (!pool || pool.trained || !pool.held) return { patch: {}, hope: 0 }
  return { patch: setCount(c.play, pool.key, 0), hope: pool.held }
}
