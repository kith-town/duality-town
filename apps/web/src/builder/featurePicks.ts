/**
 * The choices a feature asks for (SRD 2.0 and The Void's playtest), and what they do to the sheet.
 * Those made once are `Character.picks`; those that end, at a rest or a hit, are `play.picks`, so
 * Undo takes them back. Both are kept by the feature's name. The options are read from the
 * feature's own text, so they say what the book says.
 */
import { type Derived, type Play, TRAITS, type Trait } from './character'
import { find } from './data'
import type { Bonus, Part } from './stats'

export type Picks = Record<string, string[]>

/** One option of a feature's list: its name, and its rule. */
export type Option = { name: string; text: string }

const plain = (text: string) => text.replace(/\*/g, '')
const textOf = (subclass: string, name: string): string => {
  const s = find.subclass(subclass)
  return (
    [...(s?.foundation ?? []), ...(s?.specialization ?? []), ...(s?.mastery ?? [])].find(
      f => f.name === name
    )?.text ?? ''
  )
}
/** The lines of a list: "- What it says". */
const bullets = (text: string): string[] =>
  [...text.matchAll(/^- (.+)$/gm)].map(m => (m[1] as string).trim())
/** The lines of a list whose options have names: "- **Durable.** Your Armor Score…". */
const named = (text: string): Option[] =>
  bullets(text).flatMap(line => {
    const m = line.match(/^\*+(.+?)[.:]\*+ (.+)$/)
    return m ? [{ name: m[1] as string, text: m[2] as string }] : []
  })

/* ---------------------------------------------------------- made once ---- */

export type Field = {
  label: string
  /** The only answers there are. */
  options?: string[]
  /** Answers the book suggests beside the player's own. */
  suggest?: string[]
}

const saying = (n: number): Field => ({ label: `Saying or value ${n}` })

/** What a feature has the player write down or choose for good, by its name. */
const KEPT: Record<string, Field[]> = {
  // Elemental Origin (SRD p.25): "Choose one of the following elements at character creation: air, …".
  Elementalist: [
    {
      label: 'Element',
      options: (textOf('elemental-origin', 'Elementalist').match(/creation: ([^.]+)\./)?.[1] ?? '')
        .split(', ')
        .filter(Boolean)
        .map(x => x.replace(/^./, a => a.toUpperCase()))
    }
  ],
  'Elemental Breath': [{ label: 'Element', suggest: ['Electricity', 'Fire', 'Ice'] }],
  'Purposeful Design': [{ label: 'Who made you' }, { label: 'For what purpose' }],
  Dedicated: [saying(1), saying(2), saying(3)],
  'Signature Move': [{ label: 'Name' }, { label: 'Description' }]
}
export const keptFields = (feature: string): Field[] | undefined =>
  Object.hasOwn(KEPT, feature) ? KEPT[feature] : undefined

/** The longest answer a field takes. */
export const MAX_PICK = 200

/** A feature's answers with one of them changed. */
export function withPick(picks: Picks | undefined, feature: string, at: number, value: string) {
  const list = [...(picks?.[feature] ?? [])]
  list[at] = value
  return { ...picks, [feature]: Array.from(list, x => x ?? '') }
}

/** The spheres of influence the Warlock's own note offers (SRD p.26). */
export const SPHERES: string[] = (() => {
  const note = find.class('warlock')?.classFeatures.find(f => f.name === 'Note')?.text ?? ''
  const list = note.slice(note.indexOf('SPHERE OF INFLUENCE'))
  return [...list.matchAll(/^\*([^*]+)\*$/gm)].map(m => m[1] as string)
})()

/* ----------------------------------------------------- Mutagens (The Void) ---- */

const MUTAGEN_CARDS = ['Mutagens', 'Improved Mutagens', 'Mastered Mutagens']

/** The benefits a Mutant can choose from: each card adds its own. */
export const mutagenBenefits = (owned: string[]): Option[] =>
  MUTAGEN_CARDS.filter(card => owned.includes(card)).flatMap(card =>
    named(textOf('order-of-the-mutant', card))
  )
/** How many benefits one mutagen can give, and how far it moves the two traits. */
export const mutagenMost = (owned: string[]) => (owned.includes('Volatile Toxins') ? 2 : 1)
export const mutagenSize = (owned: string[]) => (owned.includes('Mastered Mutagens') ? 2 : 1)

export type Mutagen = { up: Trait; down: Trait; benefits: string[] }

export const mutagenPicks = (m: Mutagen): string[] => [`+${m.up}`, `-${m.down}`, ...m.benefits]

/** The mutagen in effect, or null: one that two devices' edits left incomplete is none. */
export function mutagenOf(play: Pick<Play, 'picks'>, owned: string[]): Mutagen | null {
  const picks = play.picks?.Mutagens ?? []
  if (!owned.includes('Mutagens') || !picks.length) return null
  const trait = (sign: string) => TRAITS.find(t => picks.includes(`${sign}${t}`))
  const [up, down] = [trait('+'), trait('-')]
  const benefits = mutagenBenefits(owned)
    .map(b => b.name)
    .filter(name => picks.includes(name))
    .slice(0, mutagenMost(owned))
  return up && down && up !== down && benefits.length ? { up, down, benefits } : null
}

/* ------------------------------------------- Elemental Incarnation (SRD p.14) ---- */

const CHANNEL = 'Elemental Incarnation'
export const ELEMENTS = named(textOf('warden-of-the-elements', CHANNEL)).map(x => x.name)

/** The element a Druid is Channeling, or null. */
export const channelOf = (play: Pick<Play, 'picks'>, owned: string[]): string | null =>
  owned.includes(CHANNEL) ? (ELEMENTS.find(x => play.picks?.[CHANNEL]?.includes(x)) ?? null) : null

/* ------------------------------------------------- Transcendence (SRD p.25) ---- */

const BENEFITS = ['severe', 'trait', 'proficiency', 'evasion'] as const
export type Benefit = (typeof BENEFITS)[number]
/** Its four benefits, in the book's words and order. */
export const TRANSCENDENCE: { key: Benefit; text: string }[] = bullets(
  textOf('elemental-origin', 'Transcendence')
).flatMap((text, i) => {
  const key = BENEFITS[i]
  return key ? [{ key, text: plain(text) }] : []
})
export const TRANSCENDENCE_MOST = 2

export type Transcended = { benefits: Benefit[]; trait: Trait | null }

export const transcendencePicks = ({ benefits, trait }: Transcended): string[] =>
  benefits.map(b => (b === 'trait' ? `trait:${trait}` : b))

export function transcendenceOf(play: Pick<Play, 'picks'>, owned: string[]): Transcended | null {
  const picks = play.picks?.Transcendence ?? []
  if (!owned.includes('Transcendence') || !picks.length) return null
  const trait = TRAITS.find(t => picks.includes(`trait:${t}`)) ?? null
  const benefits = BENEFITS.filter(b => (b === 'trait' ? trait : picks.includes(b))).slice(
    0,
    TRANSCENDENCE_MOST
  )
  return benefits.length ? { benefits, trait: benefits.includes('trait') ? trait : null } : null
}

/* -------------------------------------------------- Lunar Phases (SRD p.29) ---- */

const LUNAR = 'Lunar Phases'
/** The die's face, 1 to 6, or 0 before it is rolled. */
export function lunarOf(play: Pick<Play, 'picks'>, owned: string[]): number {
  const face = Number(play.picks?.[LUNAR]?.[0] ?? 0)
  return owned.includes(LUNAR) && face >= 1 && face <= 6 ? face : 0
}
export const phaseName = (face: number) =>
  face === 1 ? 'New' : face <= 3 ? 'Waxing' : face === 4 ? 'Full' : 'Waning'

/* ------------------------------------------------------ what they all add ---- */

export type PickEffects = {
  bonuses: { label: string; bonus: Bonus }[]
  traits: { trait: Trait; name: string; value: number }[]
  /** Added to the Proficiency. */
  proficiency: Part[]
  /** Added to the Proficiency of attacks and spells alone: Elemental Dominion's Fire. */
  attacks: Part[]
  /** Added to every damage roll. */
  damage: Part[]
}

/** What the choices in effect add to the sheet. `own` is the Proficiency without them. */
export function pickEffects(play: Play, owned: string[], own: number): PickEffects {
  const out: PickEffects = { bonuses: [], traits: [], proficiency: [], attacks: [], damage: [] }
  const add = (label: string, bonus: Bonus) => out.bonuses.push({ label, bonus })

  const mutagen = mutagenOf(play, owned)
  if (mutagen) {
    const size = mutagenSize(owned)
    out.traits.push(
      { trait: mutagen.up, name: 'Mutagens', value: size },
      { trait: mutagen.down, name: 'Mutagens', value: -size }
    )
    const has = (name: string) => mutagen.benefits.includes(name)
    if (has('Durable')) add('Durable', { armor: 2 })
    if (has('Rapidity')) add('Rapidity', { evasion: 1 })
    if (has('Ironskin')) add('Ironskin', { severe: own })
    if (has('Steelflesh')) add('Steelflesh', { major: own })
  }

  const channel = channelOf(play, owned)
  const dominion = owned.includes('Elemental Dominion')
  if (channel === 'Earth') add('Channeling Earth', { major: own, severe: own })
  if (channel === 'Air' && dominion) add('Channeling Air', { evasion: 1 })
  if (channel === 'Fire' && dominion) out.attacks.push({ label: 'Channeling Fire', value: 1 })

  const shape = transcendenceOf(play, owned)
  if (shape?.benefits.includes('severe')) add('Transcendence', { severe: 4 })
  if (shape?.benefits.includes('evasion')) add('Transcendence', { evasion: 2 })
  if (shape?.benefits.includes('proficiency'))
    out.proficiency.push({ label: 'Transcendence', value: 1 })
  if (shape?.trait) out.traits.push({ trait: shape.trait, name: 'Transcendence', value: 1 })

  const face = lunarOf(play, owned)
  const phase = face ? phaseName(face) : ''
  if (phase === 'Waxing') out.damage.push({ label: 'Waxing moon', value: 2 })
  if (phase === 'Full') add('Full moon', { major: 3, severe: 3 })
  if (phase === 'Waning') add('Waning moon', { evasion: 1 })
  return out
}

/* ------------------------------------------------------- when they end ---- */

/** The marks with a feature's choice set, or ended when there is none. */
export function setPicks(play: Pick<Play, 'picks'>, feature: string, list: string[]) {
  const { [feature]: _, ...rest } = play.picks ?? {}
  return { picks: list.length ? { ...rest, [feature]: list } : rest } satisfies Partial<Play>
}

/** What a rest ends, and the line that says so. */
const ENDS_AT_REST: Record<string, string> = {
  Mutagens: 'Your mutagen wore off: drink another on the Features page',
  [CHANNEL]: 'You stopped Channeling',
  Transcendence: 'Transcendence ended',
  'Vital Ward': 'Vital Ward ended'
}
export function picksAfterRest(play: Pick<Play, 'picks'>): {
  patch: Partial<Play>
  lines: string[]
} {
  const over = Object.keys(ENDS_AT_REST).filter(name => play.picks?.[name]?.length)
  if (!over.length) return { patch: {}, lines: [] }
  const picks = Object.fromEntries(
    Object.entries(play.picks ?? {}).filter(([name]) => !over.includes(name))
  )
  return { patch: { picks }, lines: over.map(name => ENDS_AT_REST[name] as string) }
}

/** Severe damage ends the Channeling (SRD p.14); Major or greater, Vital Ward's circle. */
export function picksAfterHit(play: Pick<Play, 'picks'>, severity: number): Partial<Play> {
  let now: Pick<Play, 'picks'> = play
  if (severity >= 3 && now.picks?.[CHANNEL]) now = setPicks(now, CHANNEL, [])
  if (severity >= 2 && now.picks?.['Vital Ward']) now = setPicks(now, 'Vital Ward', [])
  return now === play ? {} : { picks: now.picks }
}

/** A new session's moon: a Moon Witch rolls its die, and nobody else has one. */
export const newMoon = (play: Pick<Play, 'picks'>, owned: string[], d6: () => number) =>
  owned.includes(LUNAR) ? setPicks(play, LUNAR, [String(d6())]) : {}

/* --------------------------------------------- Well-Connected (SRD p.24) ---- */

/** Someone a Syndicate Rogue knows in a town. */
export type Contact = { id: string; name: string; useful: string; fact: string }
export const MAX_CONTACTS = 30
export const MAX_CONTACT_NAME = 80
export const CONTACT_FACTS = bullets(textOf('syndicate', 'Well-Connected'))

/** Contacts from an older or imported save: kept only with an id and a name. */
export function cleanContacts(x: unknown): Contact[] {
  if (!Array.isArray(x)) return []
  const text = (v: unknown, max: number) =>
    String(v ?? '')
      .trim()
      .slice(0, max)
  return x
    .filter(k => typeof k?.id === 'string')
    .map(k => ({
      id: k.id.slice(0, 40),
      name: text(k.name, MAX_CONTACT_NAME),
      useful: text(k.useful, MAX_PICK),
      fact: text(k.fact, MAX_PICK)
    }))
    .filter(k => k.name)
    .slice(0, MAX_CONTACTS)
}

/** The names of the features a character holds, for the readers above. */
export const ownedNames = (d: Pick<Derived, 'subclassCards' | 'multi'>): string[] =>
  [...d.subclassCards.flatMap(s => s.features), ...(d.multi?.subclass.foundation ?? [])].map(
    f => f.name
  )

/** A random character's answers where the book gives a list to choose from. */
export function randomPicks(features: string[], pick: (list: string[]) => string): Picks {
  return Object.fromEntries(
    features.flatMap(name => {
      const fields = keptFields(name) ?? []
      const answers = fields.map(f => pick(f.options ?? f.suggest ?? ['']))
      return answers.some(Boolean) ? [[name, answers]] : []
    })
  )
}

/** A choice that ends, in words: "+1 Agility" is for the sheet, "Agility up, Strength down, Durable" here. */
export function picksSaid(feature: string, list: string[]): string {
  const cap = (x: string) => x.replace(/^./, a => a.toUpperCase())
  if (feature === LUNAR) return list[0] ? `${list[0]}, ${phaseName(Number(list[0]))}` : ''
  return list
    .map(x =>
      x.startsWith('+')
        ? `${cap(x.slice(1))} up`
        : x.startsWith('-')
          ? `${cap(x.slice(1))} down`
          : cap(x.replace(/^trait:/, ''))
    )
    .join(', ')
}
