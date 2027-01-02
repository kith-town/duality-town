/**
 * Quick start: a finished level 1 character in a minute, for new players and
 * one-shots. Either rolled at random (with any class, ancestry or community
 * the player picked kept as asked), or one of the site's own ready-made
 * characters. Every choice follows the SRD's creation rules (SRD 2.0 p.4),
 * so the result is a character the builder would accept, and the player can
 * still change any of it there.
 *
 * The ready-made characters are written for this site. They are not the
 * pregenerated characters of any official quickstart, whose text is not in the SRD.
 */
import { isPlaytest } from 'daggerheart-reference/playtest'
import {
  type Character,
  newCharacter,
  POTIONS,
  type Potion,
  progress,
  REQUIRED_STEPS,
  startCards,
  TRAITS
} from './character'
import { ANCESTRIES, ARMOR, CLASSES, COMMUNITIES, DOMAIN_CARDS, find, WEAPONS } from './data'
import { randomPicks } from './featurePicks'
import { suggestTraits } from './traitSpread'

/** A number in [0, 1), as Math.random gives. Tests pass their own. */
export type Rng = () => number

const pick = <T>(list: readonly T[], rng: Rng): T => {
  const item = list[Math.floor(rng() * list.length)]
  if (item === undefined) throw new Error('pick from an empty list')
  return item
}

/** Names the random path draws from: the site's own, any heritage. */
export const NAMES = [
  'Arlo Venn',
  'Bryn Halloway',
  'Cassia Thorne',
  'Dax Merrow',
  'Edda Quill',
  'Fen Ashgrove',
  'Galen Rook',
  'Hollis Pike',
  'Ilsa Morrow',
  'Jory Fenwick',
  'Kestrel Dunn',
  'Lio Barrow',
  'Mira Calloway',
  'Nim Harrow',
  'Oska Vale',
  'Perrin Lusk',
  'Quinn Ashby',
  'Rhea Coldwater',
  'Sable Wick',
  'Tamsin Reed',
  'Ulric Stone',
  'Vesper Lane',
  'Wynn Hart',
  'Yara Flint',
  'Zeke Marlowe'
]

/** Weapons a random roll leaves out: a wheelchair is the player's own choice to make. */
const NOT_RANDOM = /wheelchair/

/** Playtest classes are only for a player who asks for one. */
const SRD_CLASSES = CLASSES.filter(k => !isPlaytest(k))

/** What the player asked for; anything left out is rolled. */
export type Pins = { class?: string | null; ancestry?: string | null; community?: string | null }

/**
 * A finished level 1 character. The class, ancestry and community the player
 * pinned are kept; the rest is rolled. Gear fits the class: a spellcaster's
 * weapons use its Spellcast trait, and a class without one gets no magic
 * weapons (SRD 2.0 p.56). Traits are the site's own suggested spread for the
 * build (`suggestTraits`), and the two Experiences come from the SRD's examples.
 */
export function quickCharacter(
  id: string,
  examples: { group: string; items: string[] }[],
  pins: Pins = {},
  rng: Rng = Math.random
): Character {
  const cls = find.class(pins.class ?? null) ?? pick(SRD_CLASSES, rng)
  const subclass = find.subclass(pick(cls.subclasses, rng))
  const cast = subclass?.spellcastTrait ?? null
  const usable = WEAPONS.filter(
    w =>
      w.tier === 1 &&
      !NOT_RANDOM.test(w.slug) &&
      (cast ? w.trait === cast : !w.damage.type.includes('magic'))
  )
  const primary = pick(
    usable.filter(w => w.slot === 'primary'),
    rng
  )
  const offhands = usable.filter(w => w.slot === 'secondary')
  // A caster whose trait no secondary uses can take any physical one.
  const secondaries = offhands.length
    ? offhands
    : WEAPONS.filter(
        w => w.tier === 1 && w.slot === 'secondary' && !w.damage.type.includes('magic')
      )
  const secondary =
    primary.burden === 'Two-Handed' || rng() < 0.4 ? null : pick(secondaries, rng).slug

  const cards = (cls.domains as string[]).map(
    domain =>
      pick(
        DOMAIN_CARDS.filter(k => k.domain === domain && k.level === 1),
        rng
      ).slug
  )
  // Prepared: a third level 1 card, from either domain.
  if (startCards({ subclass: subclass?.slug ?? null }) > cards.length)
    cards.push(
      pick(
        DOMAIN_CARDS.filter(
          k =>
            (cls.domains as string[]).includes(k.domain) && k.level === 1 && !cards.includes(k.slug)
        ),
        rng
      ).slug
    )
  const groups = [...examples].filter(g => g.items.length)
  const first = groups.length ? pick(groups, rng) : undefined
  const second =
    groups.length > 1
      ? pick(
          groups.filter(g => g !== first),
          rng
        )
      : first
  const experience = (g: typeof first, not?: string) =>
    g
      ? pick(
          g.items.filter(x => x !== not),
          rng
        )
      : 'Adventurer'
  const exp1 = experience(first)
  const exp2 = experience(second, exp1)

  const c: Character = {
    ...newCharacter(id),
    name: pick(NAMES, rng),
    class: cls.slug,
    subclass: subclass?.slug ?? null,
    ancestry: find.ancestry(pins.ancestry ?? null)?.slug ?? pick(ANCESTRIES, rng).slug,
    community: find.community(pins.community ?? null)?.slug ?? pick(COMMUNITIES, rng).slug,
    primary: primary.slug,
    secondary,
    armor: pick(
      ARMOR.filter(a => a.tier === 1),
      rng
    ).slug,
    potion: pick(Object.keys(POTIONS) as Potion[], rng),
    classItem: rng() < 0.5 ? 0 : 1,
    experiences: [exp1, exp2],
    cards: cards.slice(0, startCards({ subclass: subclass?.slug ?? null }))
  }
  const ancestry = find.ancestry(c.ancestry)
  const holds = [...(subclass?.foundation ?? []), ...(ancestry?.features ?? [])].map(f => f.name)
  const picks = randomPicks(holds, list => pick(list, rng))
  return withTraits({ ...c, ...(Object.keys(picks).length ? { picks } : {}) })
}

/** Give the build the site's suggested trait spread. */
function withTraits(c: Character): Character {
  const { traits } = suggestTraits(c)
  return { ...c, traits: Object.fromEntries(TRAITS.map(t => [t, traits[t]])) as typeof c.traits }
}

/** Whether a character has every step the builder requires. */
export const finished = (c: Character) => {
  const p = progress(c)
  return REQUIRED_STEPS.every(s => p[s])
}

/* ---- Ready-made characters ---- */

export type ReadyMade = {
  key: string
  /** One line on who they are and how they play, for someone new. */
  pitch: string
  /** How hard they are to run, for a first game. */
  ease: 'Simple' | 'Moderate'
  build: Pick<
    Character,
    | 'name'
    | 'pronouns'
    | 'class'
    | 'subclass'
    | 'ancestry'
    | 'community'
    | 'primary'
    | 'secondary'
    | 'armor'
    | 'potion'
    | 'classItem'
    | 'experiences'
    | 'cards'
    | 'background'
  >
}

/**
 * The site's own ready-made characters: names, Experiences and stories written
 * here, choices from the SRD. Traits are worked out by `suggestTraits`.
 */
export const READY_MADE: ReadyMade[] = [
  {
    key: 'brannoc',
    pitch: 'Takes hits for the party.',
    ease: 'Simple',
    build: {
      name: 'Brannoc Tull',
      pronouns: 'he/him',
      class: 'guardian',
      subclass: 'stalwart',
      ancestry: 'galapa',
      community: 'hearthborne',
      primary: 'mace',
      secondary: 'tower-shield',
      armor: 'chainmail-armor',
      potion: 'health',
      classItem: 0,
      experiences: ['Ferryman on the Grey River', 'Never Leaves Anyone Behind'],
      cards: ['i-am-your-shield', 'get-back-up'],
      background: []
    }
  },
  {
    key: 'tamsin',
    pitch: 'Hits hard up close.',
    ease: 'Simple',
    build: {
      name: 'Tamsin Holt',
      pronouns: 'she/her',
      class: 'warrior',
      subclass: 'call-of-the-brave',
      ancestry: 'orc',
      community: 'ridgeborne',
      primary: 'longsword',
      secondary: null,
      armor: 'chainmail-armor',
      potion: 'health',
      classItem: 1,
      experiences: ['Caravan Guard', 'Arm-Wrestling Champion'],
      cards: ['whirlwind', 'untouchable'],
      background: []
    }
  },
  {
    key: 'pell',
    pitch: 'Sneaks and steals.',
    ease: 'Moderate',
    build: {
      name: 'Pell Lanterly',
      pronouns: 'they/them',
      class: 'rogue',
      subclass: 'nightwalker',
      ancestry: 'faerie',
      community: 'slyborne',
      primary: 'dagger',
      secondary: 'small-dagger',
      armor: 'leather-armor',
      potion: 'stamina',
      classItem: 0,
      experiences: ['Rooftop Runner', 'Fence for the Night Market'],
      cards: ['pick-and-pull', 'deft-deceiver'],
      background: []
    }
  },
  {
    key: 'oriel',
    pitch: 'Heals the party.',
    ease: 'Moderate',
    build: {
      name: 'Oriel Fennick',
      pronouns: 'she/her',
      class: 'druid',
      subclass: 'warden-of-renewal',
      ancestry: 'firbolg',
      community: 'wildborne',
      primary: 'shortstaff',
      secondary: null,
      armor: 'leather-armor',
      potion: 'health',
      classItem: 0,
      experiences: ['Herbalist', 'Raised by the Old Wood'],
      cards: ['natures-tongue', 'rune-ward'],
      background: []
    }
  },
  {
    key: 'isolde',
    pitch: 'Casts spells from range.',
    ease: 'Moderate',
    build: {
      name: 'Isolde Marrow',
      pronouns: 'she/her',
      class: 'wizard',
      subclass: 'school-of-knowledge',
      ancestry: 'gnome',
      community: 'loreborne',
      primary: 'wand',
      secondary: null,
      armor: 'gambeson-armor',
      potion: 'stamina',
      classItem: 1,
      experiences: ['Archivist of Forgotten Maps', 'Knows Someone Who Knows'],
      cards: ['book-of-illiat', 'mending-touch', 'book-of-tyfar'],
      background: []
    }
  }
]

/** A ready-made character, as a new character of the player's own to play and change. */
export function readyMade(id: string, r: ReadyMade): Character {
  return withTraits({ ...newCharacter(id), ...r.build })
}
