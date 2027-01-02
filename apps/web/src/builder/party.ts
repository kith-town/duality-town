/**
 * The party a character plays with: the other characters assigned to the same
 * campaign (docs/adr/004-live-table.md), as the campaign's room has them. The
 * room never holds a player's notes, and nothing here reads them.
 *
 * Read only: a feature that names "an ally" can show the ally's Experiences,
 * marks and features, but only the ally's own player changes the ally's sheet.
 *
 * `PARTY_FEATURES` lists the SRD 2.0 features held by one character that work
 * on another character's roll, rest or session. Each entry cites its page;
 * the sheet, the dice tray and the rest dialog read them from here.
 */
import type { RollSaid, Seat, TableSnapshot } from '../table/protocol'
import { type Character, type Derived, derive, upgrade } from './character'

export type Ally = {
  account: string
  /** The player's Discord display name. */
  player: string
  c: Character
  /** The ally's full sheet, read only, in the campaign. */
  sheet: string
}

export type Party = {
  /** The campaign's name. */
  name: string
  /** The campaign, for a link back to it. */
  href: string
  allies: Ally[]
  /** Shows a roll to the whole table; its id, or null when it is not connected. */
  share?: (roll: RollSaid) => string | null
  /** The rolls the table has. */
  shown?: string[]
  /** It is the GM who rolls, for a player who is out; and the roll that was refused, with why. */
  gm?: { refused: { id: string; why: string } | null }
}

/** The seats' characters, by account, read as the Builder reads its own. */
export function seatCharacters(seats: Seat[] | undefined): Map<string, Character> {
  const map = new Map<string, Character>()
  for (const s of seats ?? []) {
    if (!s.character) continue
    try {
      const c = upgrade(s.character as Character)
      derive(c)
      map.set(s.accountId, c)
    } catch {
      // A body this version cannot read: the player shows by name only.
    }
  }
  return map
}

/** Everyone at the table but `account`, as allies of `account`'s character. */
export function partyOf(
  table: Pick<TableSnapshot, 'name' | 'seats'>,
  account: string,
  links: { campaign: string; sheet: (account: string) => string }
): Party {
  const chars = seatCharacters(table.seats)
  const allies: Ally[] = []
  for (const s of table.seats) {
    const c = chars.get(s.accountId)
    if (s.accountId === account || !c) continue
    allies.push({
      account: s.accountId,
      player: s.name,
      c,
      sheet: links.sheet(s.accountId)
    })
  }
  return { name: table.name || 'Untitled campaign', href: links.campaign, allies }
}

/* ------------------------------------------------------------ features ---- */

/**
 * A feature a character holds, with `owner` keyed as the sheet keys its
 * limited uses (`Uses` in Rest.tsx): "class:Rally", "card:tactician".
 */
export type Held = { owner: string; name: string; text: string }

/** Every feature in play: class, subclass cards, heritage, transformation and loadout. */
export function heldFeatures(d: Derived): Held[] {
  const out: Held[] = []
  const add = (owner: string, list: { name: string; text: string }[] | undefined) => {
    for (const f of list ?? [])
      out.push({ owner: `${owner}:${f.name}`, name: f.name, text: f.text })
  }
  if (d.cls) out.push({ owner: 'hope-feature', ...d.cls.hopeFeature })
  add('class', d.cls?.classFeatures)
  for (const sc of d.subclassCards) add(`subclass:${sc.stage}`, sc.features)
  if (d.multi) {
    add('multi-class', d.multi.cls.classFeatures)
    add('multi-subclass', d.multi.subclass.foundation)
  }
  add('ancestry', d.ancestryFeatures)
  add('community', d.community?.features)
  add('transformation', d.transformation?.features)
  for (const k of d.loadout) out.push({ owner: `card:${k.slug}`, name: k.name, text: k.text })
  return out
}

/** The vault's cards, named as `heldFeatures` names the loadout's. */
export const vaultedCards = (d: Derived): Held[] =>
  d.vault.map(k => ({ owner: `card:${k.slug}`, name: k.name, text: k.text }))

/** Whether a feature's limited use is spent on the sheet of the character holding it. */
export const spent = (c: Character, owner: string) =>
  (c.play.used ?? []).some(k => k.includes(`:${owner}#`))

/** When a party feature comes into play for the ally it helps. */
export type Moment =
  /** After the ally's action roll, whatever the result. */
  | 'roll'
  /** After the ally's roll comes up with Fear. */
  | 'fear'
  /** After the ally's action roll fails. */
  | 'fail'
  /** When the holder Helps the ally: the ally may add the holder's Experience. */
  | 'help'
  /** The holder's Rally Die, added to the ally's roll. */
  | 'rally'
  /** A Tag Team Roll started with the holder costs less. */
  | 'tagteam'
  /** At the start of each session. */
  | 'session'
  /** A downtime move the whole party may take. */
  | 'rest'

type Rule = {
  name: string
  /** Where the feature is printed in SRD 2.0. */
  page: number
  href: string
  moment: Moment
  /** Hope the holder spends. */
  hope?: number
  /** What it does for the ally, in our words. */
  gives: string
}

/** Features one character holds that change another character's play (SRD 2.0). */
export const PARTY_FEATURES: Rule[] = [
  {
    name: 'Rally',
    page: 10,
    href: '/classes/bard/',
    moment: 'rally',
    gives: 'Once per session gives you a Rally Die to add to a roll or clear Stress with'
  },
  {
    name: 'Hallowed Aura',
    page: 32,
    href: '/ancestries/aetheris/',
    moment: 'fear',
    gives: 'Can turn your roll with Fear into a roll with Hope, once per long rest'
  },
  {
    name: 'Luckbender',
    page: 34,
    href: '/ancestries/faerie/',
    moment: 'roll',
    hope: 3,
    gives: 'Can reroll your Duality Dice after an action roll, once per session'
  },
  {
    name: 'Reassurance',
    page: 221,
    href: '/domain-cards/reassurance/',
    moment: 'roll',
    gives: 'Can let you reroll your dice after an action roll, once per rest'
  },
  {
    name: 'Adjust Reality',
    page: 207,
    href: '/domain-cards/adjust-reality/',
    moment: 'roll',
    hope: 5,
    gives: 'Can change the result of any roll you make to one of your choice'
  },
  {
    name: 'Witch’s Charm',
    page: 29,
    href: '/classes/witch/',
    moment: 'fail',
    hope: 3,
    gives: 'Can turn your failed action roll into a success with Fear'
  },
  {
    name: 'Support Tank',
    page: 223,
    href: '/domain-cards/support-tank/',
    moment: 'fail',
    hope: 2,
    gives: 'Can let you reroll your Hope or Fear Die after a failed roll'
  },
  {
    name: 'Tactician',
    page: 209,
    href: '/domain-cards/tactician/',
    moment: 'help',
    gives: 'When they Help you, you can spend a Hope to add one of their Experiences'
  },
  {
    name: 'Camaraderie',
    page: 28,
    href: '/subclasses/call-of-the-brave/',
    moment: 'tagteam',
    gives: 'A Tag Team Roll you start with them costs 2 Hope instead of 3'
  },
  {
    name: 'Luckbringer',
    page: 36,
    href: '/ancestries/halfling/',
    moment: 'session',
    gives: 'You gain a Hope at the start of each session'
  },
  {
    name: 'Martial Preparation',
    page: 28,
    href: '/subclasses/call-of-the-slayer/',
    moment: 'rest',
    gives: 'You can take the Martial Preparation downtime move for a d6 Slayer Die'
  }
]

/** A party feature one ally holds, and whether they can use it now. */
export type Gift = {
  rule: Rule
  ally: Ally
  /** The holder's own use key owner, for their limited use. */
  owner: string
  /** Why it is not available now: its use is spent, or the holder lacks the Hope. */
  blocked: string | null
}

/** Every party feature the allies hold, in the order of `PARTY_FEATURES`. */
export function giftsFrom(allies: Ally[]): Gift[] {
  const held = allies.map(ally => ({ ally, list: heldFeatures(derive(ally.c)) }))
  const out: Gift[] = []
  for (const rule of PARTY_FEATURES)
    for (const { ally, list } of held) {
      const f = list.find(x => x.name === rule.name)
      if (!f) continue
      const name = ally.c.name || ally.player
      // Camaraderie's mark is the holder's extra roll; its discount never runs out.
      const blocked =
        rule.moment !== 'tagteam' && spent(ally.c, f.owner)
          ? `${name} has used it`
          : rule.hope && ally.c.play.hope < rule.hope
            ? `${name} needs ${rule.hope} Hope, holds ${ally.c.play.hope}`
            : null
      out.push({ rule, ally, owner: f.owner, blocked })
    }
  return out
}

/**
 * A Rally Die spent this session, marked on the sheet of the character who rolled
 * it. `from` is the Bard's account, or `own` for the Bard's own die.
 */
export const RALLY_USE = (from: string) => `session:rally-${from}:Rally Die#0`

/** The Rally Dice this character still holds: one from each Bard, its own included (SRD p.10). */
export function ralliesFor(
  c: Character,
  d: Derived,
  allies: Ally[]
): { from: string; name: string; sides: number }[] {
  const used = c.play.used ?? []
  const own = heldFeatures(d).some(f => f.name === 'Rally')
  return [
    ...(own ? [{ from: 'own', name: 'your own', sides: rallyDie(c) }] : []),
    ...giftsFrom(allies)
      .filter(g => g.rule.moment === 'rally')
      .map(g => ({
        from: g.ally.account,
        name: g.ally.c.name || g.ally.player,
        sides: rallyDie(g.ally.c)
      }))
  ].filter(r => !used.includes(RALLY_USE(r.from)))
}

/** A Bard ally's Rally Die (SRD p.10): d6, d8 from level 5, d10 with Epic Poetry (p.11). */
export function rallyDie(ally: Character): number {
  const d = derive(ally)
  if (heldFeatures(d).some(f => f.name === 'Epic Poetry')) return 10
  return d.level >= 5 ? 8 : 6
}

/* ------------------------------------------------- borrowed Experiences ---- */

/** An ally's Experience, offered to this character's roll. */
export type Borrowed = {
  key: string
  ally: string
  name: string
  value: number
  /** What lets this character use it. */
  via: 'Found Family' | 'Communion Relic' | 'Tactician'
  /** The use it spends on this character's sheet, if it is limited. */
  use?: string
}

/** Use keys for the two features that borrow an ally's Experience once per rest. */
export const FOUND_FAMILY_USE = 'rest:community:Found Family#0'
export const COMMUNION_RELIC_USE = 'rest:item:Communion Relic#0'

/** Whether this character carries a Communion Relic (SRD p.79) in its inventory. */
export const carriesRelic = (c: Character) =>
  c.play.inventory.some(i => i.name.trim().toLowerCase() === 'communion relic')

/**
 * The allies' Experiences this character can add to a roll for a Hope (the
 * same price as its own): through Found Family (Reborne, SRD p.40) or a
 * Communion Relic (p.79), once per rest each, from any ally; through an
 * ally's Tactician (p.209), that ally's own, when they Help.
 */
export function borrowable(c: Character, d: Derived, allies: Ally[]): Borrowed[] {
  const used = c.play.used ?? []
  const via: { via: Borrowed['via']; use: string }[] = []
  if (
    d.community?.features.some(f => f.name === 'Found Family') &&
    !used.includes(FOUND_FAMILY_USE)
  )
    via.push({ via: 'Found Family', use: FOUND_FAMILY_USE })
  if (carriesRelic(c) && !used.includes(COMMUNION_RELIC_USE))
    via.push({ via: 'Communion Relic', use: COMMUNION_RELIC_USE })
  const out: Borrowed[] = []
  for (const ally of allies) {
    const ad = derive(ally.c)
    const name = ally.c.name || ally.player
    const tactician = ad.loadout.some(k => k.name === 'Tactician')
    // Found Family before a relic: the relic's use is kept for when the card's is spent.
    const ways = [...via.slice(0, 1), ...(tactician ? [{ via: 'Tactician' as const }] : [])]
    for (const e of ad.experiences.filter(x => x.name))
      for (const way of ways)
        out.push({
          key: `${way.via}:${ally.account}:${e.index}`,
          ally: name,
          name: e.name,
          value: e.value,
          via: way.via,
          ...('use' in way ? { use: way.use } : {})
        })
  }
  return out
}

/**
 * Tag Team Rolls (SRD p.47): once per session, 3 Hope; Camaraderie (p.28) changes
 * both, and its extra roll is the mark on its own card.
 */
export const TAG_TEAM_USE = 'session:tag-team#0'

export function tagTeam(
  c: Character,
  d: Derived,
  partner: Ally
): { cost: number; left: number; use: string | null } {
  const mine = heldFeatures(d).find(f => f.name === 'Camaraderie')
  const theirs = heldFeatures(derive(partner.c)).some(f => f.name === 'Camaraderie')
  const used = c.play.used ?? []
  const open = [TAG_TEAM_USE, ...(mine ? [`session:${mine.owner}#0`] : [])].filter(
    k => !used.includes(k)
  )
  return { cost: theirs ? 2 : 3, left: open.length, use: open[0] ?? null }
}
