/**
 * Campaign rulesets: the optional mechanics a campaign adopts, rule by rule.
 *
 * Every ruleset here is in SRD 2.0, which is Public Game Content: the
 * Supplemental Campaign Mechanics (pp.190-205) and the Witherwild frame's
 * Corruption mechanic (p.189; SRD p.1 names the frame Public Game Content).
 * A rule has its name alone: what it does is read on the ruleset's page. A ruleset is a campaign style: a
 * Grimdark campaign takes some or all of the Grimdark rules. Rules marked
 * `sheet` change the sheets of the characters assigned to the campaign
 * (`builder/RulesPanel.tsx`); the rest are for the GM, with the rules page.
 *
 * The GM's own rules (`HomebrewRule`) sit beside them, private to the
 * campaign as its homebrew adversaries are: a name, the GM's text, and what a
 * sheet tracks for it.
 */

export type Rule = {
  /** `<ruleset>.<rule>`, as a campaign stores it. */
  id: string
  name: string
  /** What it puts on the sheets of the campaign's characters, if anything. */
  sheet?: string
}

export type Ruleset = {
  id: string
  name: string
  /** SRD 2.0 page. */
  page: number
  /** The reference page at /rules/<slug>/, where there is one. */
  rule: string | null
  rules: Rule[]
}

const set = (
  id: string,
  name: string,
  page: number,
  rule: string | null,
  rules: Omit<Rule, 'id'>[],
  ids: string[]
): Ruleset => ({
  id,
  name,
  page,
  rule,
  rules: rules.map((r, i) => ({ ...r, id: `${id}.${ids[i]}` }))
})

export const RULESETS: Ruleset[] = [
  set(
    'core',
    'Optional core rules',
    50,
    'combat',
    [
      {
        name: 'Massive damage',
        sheet: 'a Massive threshold that marks 4 Hit Points'
      }
    ],
    ['massive']
  ),
  set(
    'grimdark',
    'Grimdark',
    195,
    'grimdark-campaigns',
    [
      {
        name: 'Scars',
        sheet: 'a place to add and heal scars'
      },
      {
        name: 'Shadow-Touched adversaries'
      },
      {
        name: 'Shadow-Touched PCs',
        sheet: 'a Shadow-Touched switch'
      },
      {
        name: 'Sacred Bonfires',
        sheet: 'a button for the 3 Hope'
      }
    ],
    ['scars', 'shadow-adversaries', 'shadow-pcs', 'bonfires']
  ),
  set(
    'witherwild',
    'Witherwild',
    184,
    'the-witherwild',
    [
      {
        name: 'Withered adversaries'
      },
      {
        name: 'Wither tokens',
        sheet: 'Wither tokens and the Fear Die roll'
      }
    ],
    ['withered', 'tokens']
  ),
  set(
    'tech',
    'Tech-Based',
    195,
    'tech-based-campaigns',
    [
      {
        name: 'Tech damage'
      },
      {
        name: 'Iconic weapons'
      },
      {
        name: 'Credits and Scrap',
        sheet: 'Credits and Scrap instead of gold'
      },
      {
        name: 'Tech Link',
        sheet: 'a line for the Tech Link'
      }
    ],
    ['damage', 'iconic', 'credits', 'link']
  ),
  set(
    'school',
    'Floating Magic School',
    199,
    'floating-magic-school-campaigns',
    [
      {
        name: 'Flight',
        sheet: 'the artifact, and whether they are flying'
      },
      {
        name: 'Less lethal',
        sheet: 'a reminder with the death moves'
      }
    ],
    ['flight', 'less-lethal']
  ),
  set(
    'fairy-tale',
    'Fairy Tale',
    200,
    'fairy-tale-campaigns',
    [
      {
        name: 'Curses',
        sheet: 'the Cursed condition'
      },
      {
        name: 'Transforming adversaries'
      },
      {
        name: 'Villains built together'
      }
    ],
    ['curses', 'transforming', 'villains']
  ),
  set(
    'monster-hunting',
    'Monster Hunting',
    201,
    'monster-hunting-campaigns',
    [
      {
        name: 'Hunting equipment and the hunt'
      }
    ],
    ['hunt']
  ),
  set('western', 'Western', 197, 'western-campaigns', [{ name: 'Weapons and loot' }], ['loot']),
  set(
    'colossal',
    'Colossal Adversaries',
    198,
    'colossal-adversaries',
    [
      {
        name: 'Colossus fights'
      }
    ],
    ['fights']
  ),
  set(
    'hex-crawl',
    'Hex Crawl',
    203,
    'hex-crawl-campaigns',
    [
      {
        name: 'The hex crawl'
      }
    ],
    ['crawl']
  ),
  set('feasts', 'Feasts', 192, 'feasts', [{ name: 'Feasts' }], ['feasts']),
  set(
    'factions',
    'Factions',
    190,
    'faction-tracking',
    [
      {
        name: 'Faction tracking'
      }
    ],
    ['tracking']
  ),
  set(
    'everyday-hero',
    'Everyday Heroes',
    191,
    'everyday-hero-starting-equipment',
    [
      {
        name: 'Everyday hero starting equipment'
      }
    ],
    ['equipment']
  )
]

export const RULES: Rule[] = RULESETS.flatMap(s => s.rules)

export const ruleset = (id: string) => RULESETS.find(s => s.id === id)

/* ------------------------------------------------------------ homebrew --- */

export type TrackerKind = 'counter' | 'toggle' | 'condition'
export type RuleTracker = { id: string; name: string; kind: TrackerKind; max: number }

/** A rule the GM wrote for this campaign. */
export type HomebrewRule = {
  id: string
  name: string
  /** The GM's own words, Markdown. */
  text: string
  /** Puts the Scars card on sheets, as Grimdark's Scars rule does. */
  scars: boolean
  trackers: RuleTracker[]
}

/** What a campaign adopts: SRD rules by id, and the GM's own. */
export type Rules = { on: string[]; homebrew: HomebrewRule[] }

export const emptyRules = (): Rules => ({ on: [], homebrew: [] })

export const MAX_HOMEBREW_RULES = 20
export const MAX_TRACKERS = 8
export const MAX_RULE_TEXT = 4000
export const MAX_RULE_NAME = 80
export const MAX_COUNTER = 99

const TRACKER_KINDS = new Set<TrackerKind>(['counter', 'toggle', 'condition'])
const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '')
const id = (x: unknown) => typeof x === 'string' && x.length > 0 && x.length <= 40

/** Rules from anywhere (a save, a socket, an import), checked and trimmed; never throws. */
export function readRules(x: unknown): Rules {
  if (x === null || typeof x !== 'object' || Array.isArray(x)) return emptyRules()
  const r = x as Record<string, unknown>
  const on = Array.isArray(r.on)
    ? RULES.map(x => x.id).filter(k => (r.on as unknown[]).includes(k))
    : []
  const homebrew: HomebrewRule[] = []
  for (const h of Array.isArray(r.homebrew) ? r.homebrew : []) {
    if (homebrew.length >= MAX_HOMEBREW_RULES) break
    if (h === null || typeof h !== 'object') continue
    const m = h as Record<string, unknown>
    if (!id(m.id) || homebrew.some(x => x.id === m.id)) continue
    const trackers: RuleTracker[] = []
    for (const t of Array.isArray(m.trackers) ? m.trackers : []) {
      if (trackers.length >= MAX_TRACKERS) break
      if (t === null || typeof t !== 'object') continue
      const k = t as Record<string, unknown>
      if (!id(k.id) || !TRACKER_KINDS.has(k.kind as TrackerKind)) continue
      if (trackers.some(x => x.id === k.id)) continue
      const max = typeof k.max === 'number' && Number.isInteger(k.max) ? k.max : 0
      trackers.push({
        id: k.id as string,
        name: str(k.name, MAX_RULE_NAME),
        kind: k.kind as TrackerKind,
        max: Math.max(0, Math.min(MAX_COUNTER, max))
      })
    }
    homebrew.push({
      id: m.id as string,
      name: str(m.name, MAX_RULE_NAME),
      text: str(m.text, MAX_RULE_TEXT),
      scars: m.scars === true,
      trackers
    })
  }
  return { on, homebrew }
}

/** Whether `rules` turns on rule `id` (`grimdark.scars`). */
export const has = (rules: Rules | null | undefined, id: string) => !!rules?.on.includes(id)

/** Whether the Scars card belongs on the sheet: Grimdark's rule, Wither tokens, or a GM's rule. */
export const usesScars = (rules: Rules | null | undefined) =>
  has(rules, 'grimdark.scars') ||
  has(rules, 'witherwild.tokens') ||
  !!rules?.homebrew.some(h => h.scars)

/** Conditions the campaign's rules add to the sheet's three. */
export function ruleConditions(rules: Rules | null | undefined): string[] {
  const out = has(rules, 'fairy-tale.curses') ? ['Cursed'] : []
  for (const h of rules?.homebrew ?? [])
    for (const t of h.trackers)
      if (t.kind === 'condition' && t.name.trim() && !out.includes(t.name.trim()))
        out.push(t.name.trim())
  return out
}

/** The rulesets with at least one rule on, in catalogue order. */
export const adopted = (rules: Rules | null | undefined) =>
  RULESETS.filter(s => s.rules.some(r => has(rules, r.id)))

/** "All", "2 of 4" or "" for a ruleset in a campaign's rules. */
export function share(rules: Rules, s: Ruleset): string {
  const n = s.rules.filter(r => has(rules, r.id)).length
  return n === 0 ? '' : n === s.rules.length ? 'All rules' : `${n} of ${s.rules.length} rules`
}

/** Turn one rule, or a whole ruleset, on or off. */
export function toggle(rules: Rules, ids: string[], on: boolean): Rules {
  const next = new Set(rules.on)
  for (const k of ids) on ? next.add(k) : next.delete(k)
  return { ...rules, on: RULES.map(r => r.id).filter(k => next.has(k)) }
}

/**
 * A campaign as a character in it knows it: which one, and its rules. Set on
 * the character when it is assigned to the campaign (`campaigns/LiveTable.tsx`)
 * or linked into the GM's own party, so the sheet shows the rules offline too.
 */
export type CampaignLink = {
  /** The GM's campaign id, or the live table's id for a player. */
  id: string
  table: string | null
  name: string
  rules: Rules
}

export function readLink(x: unknown): CampaignLink | null {
  if (x === null || typeof x !== 'object' || Array.isArray(x)) return null
  const l = x as Record<string, unknown>
  if (!id(l.id)) return null
  return {
    id: l.id as string,
    table: id(l.table) ? (l.table as string) : null,
    name: str(l.name, MAX_RULE_NAME),
    rules: readRules(l.rules)
  }
}

export const sameLink = (a: CampaignLink | null | undefined, b: CampaignLink | null | undefined) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
