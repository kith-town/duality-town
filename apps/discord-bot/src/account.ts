/**
 * A player's own duality.town data, found by their Discord id: the account
 * sign-in made (apps/web/migrations/0001_sign_in.sql), its characters and its
 * campaigns. Read here; the few writes (marks from play, a campaign's Fear,
 * channel bindings) are in play.ts. Replies about it are always ephemeral.
 *
 * The bodies are the apps' own JSON (apps/web/src/builder/character.ts,
 * apps/web/src/campaigns/campaign.ts). The bot reads the few fields it shows and
 * tolerates any it doesn't find, so a change there never breaks a reply here.
 */
import { all } from 'daggerheart-reference'
import { type Character, type Derived, derive, upgrade } from '../../web/src/builder/character'
import { ACCENT, type Block, type Card, signed, stats, title, track } from './components'
import { SITE, urlOf } from './reference'

/** The slice of D1 the bot uses, so tests run it on `bun:sqlite`. */
export type Sql = {
  first<Row>(query: string, ...bindings: (string | number | null)[]): Promise<Row | null>
  all<Row>(query: string, ...bindings: (string | number | null)[]): Promise<Row[]>
  /** A write: how many rows it changed. */
  run(query: string, ...bindings: (string | number | null)[]): Promise<number>
}

export function d1Sql(db: D1Database): Sql {
  return {
    first: (query, ...b) =>
      db
        .prepare(query)
        .bind(...b)
        .first(),
    async all<Row>(query: string, ...b: (string | number | null)[]) {
      return (
        await db
          .prepare(query)
          .bind(...b)
          .all<Row>()
      ).results
    },
    async run(query, ...b) {
      return (
        await db
          .prepare(query)
          .bind(...b)
          .run()
      ).meta.changes
    },
  }
}

export type Account = { accountId: string; name: string | null }

export async function accountOf(sql: Sql, discordId: string): Promise<Account | null> {
  const row = await sql.first<{ account_id: string; name: string | null }>(
    'select account_id, name from accounts where discord_id = ?',
    discordId,
  )
  return row ? { accountId: row.account_id, name: row.name } : null
}

type Body = Record<string, unknown>

async function bodies(
  sql: Sql,
  table: 'characters' | 'campaigns',
  accountId: string,
): Promise<Body[]> {
  const rows = await sql.all<{ body: string }>(
    `select body from ${table} where account_id = ? and deleted_at is null order by updated_at desc`,
    accountId,
  )
  const out: Body[] = []
  for (const r of rows) {
    try {
      const b = JSON.parse(r.body) as unknown
      if (b && typeof b === 'object') out.push(b as Body)
    } catch {
      // A body the bot can't read is left out, never an error.
    }
  }
  return out
}

const str = (v: unknown) => (typeof v === 'string' ? v : null)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

const nameIn = (
  collection: 'classes' | 'subclasses' | 'ancestries' | 'communities',
  slug: unknown,
) =>
  typeof slug === 'string' ? (all(collection).find((e) => e.slug === slug)?.name ?? null) : null

/** What a character card shows, read from its body. */
export type CharacterSummary = {
  id: string
  name: string
  level: number
  /** "Stalwart Guardian", "Bard", or null before a class is chosen. */
  calling: string | null
  heritage: string | null
  hope: number | null
  hp: number | null
  stress: number | null
  traits: [string, number][]
  experiences: string[]
  /** The whole sheet as the Builder works it out, or null if the body can't be read as one. */
  sheet: Sheet | null
}

/** What the Builder's sheet shows, worked out by its own `derive` so the two never disagree. */
export type Sheet = {
  pronouns: string
  derived: Derived
  play: Character['play']
  /** The character's artwork, when it is uploaded (`/api/portraits/<key>/` is public by key). */
  portrait: string | null
}

function sheetOf(b: Body): Sheet | null {
  try {
    const c = upgrade(b as unknown as Character)
    const portrait =
      c.portrait?.kind === 'upload' ? `${SITE}/api/portraits/${c.portrait.key}/` : null
    return { pronouns: c.pronouns ?? '', derived: derive(c), play: c.play, portrait }
  } catch {
    return null
  }
}

const TRAITS = ['agility', 'strength', 'finesse', 'instinct', 'presence', 'knowledge'] as const

export function summarize(b: Body): CharacterSummary | null {
  const id = str(b.id)
  if (!id) return null
  const levels = Array.isArray(b.levels) ? b.levels : []
  const cls = nameIn('classes', b.class)
  const sub = nameIn('subclasses', b.subclass)
  const ancestry = nameIn('ancestries', b.ancestry)
  const community = nameIn('communities', b.community)
  const play = (b.play && typeof b.play === 'object' ? b.play : {}) as Body
  const traits = (b.traits && typeof b.traits === 'object' ? b.traits : {}) as Body
  const experiences = [
    ...(Array.isArray(b.experiences) ? b.experiences : []),
    ...levels.map((l) => (l && typeof l === 'object' ? (l as Body).experience : null)),
  ].filter((x): x is string => typeof x === 'string' && x.trim() !== '')
  return {
    id,
    name: str(b.name)?.trim() || 'Unnamed character',
    level: levels.length + 1,
    calling: cls ? (sub ? `${sub} ${cls}` : cls) : null,
    heritage: [community, ancestry].filter(Boolean).join(' ') || null,
    hope: num(play.hope),
    hp: num(play.hp),
    stress: num(play.stress),
    traits: TRAITS.flatMap((t) => {
      const v = num(traits[t])
      return v === null ? [] : [[t, v] as [string, number]]
    }),
    experiences,
    sheet: sheetOf(b),
  }
}

export async function charactersOf(sql: Sql, accountId: string): Promise<CharacterSummary[]> {
  return (await bodies(sql, 'characters', accountId))
    .map(summarize)
    .filter((c): c is CharacterSummary => c !== null)
}

export type CampaignSummary = {
  id: string
  name: string
  pitch: string | null
  party: string[]
  /** Party members with their levels, for the campaign card. */
  members: { name: string; level: number | null }[]
  fear: number | null
  countdowns: { name: string; value: number; start: number | null; kind: string | null }[]
  encounters: number
  /** Encounters by status: planned, running, done. */
  encounterStatus: Record<string, number>
  sessions: { count: number; last: string | null }
}

export function summarizeCampaign(b: Body): CampaignSummary | null {
  const id = str(b.id)
  if (!id) return null
  const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : [])
  const members = list(b.party).flatMap((p) => {
    const name = str((p as Body | null)?.name)
    return name ? [{ name, level: num((p as Body).level) }] : []
  })
  const encounterStatus: Record<string, number> = {}
  for (const e of list(b.encounters)) {
    const status = str((e as Body | null)?.status) ?? 'planned'
    encounterStatus[status] = (encounterStatus[status] ?? 0) + 1
  }
  const sessions = list(b.sessions)
    .map((x) => x as Body | null)
    .filter((x): x is Body => !!x)
    .sort((x, y) => (num(y.number) ?? 0) - (num(x.number) ?? 0))
  return {
    id,
    name: str(b.name)?.trim() || 'Untitled campaign',
    pitch: str(b.pitch)?.trim() || null,
    party: members.map((m) => m.name),
    members,
    fear: num(b.fear),
    countdowns: list(b.countdowns).flatMap((c) => {
      const x = c as Body | null
      const name = str(x?.name)
      const value = num(x?.value)
      return name && value !== null
        ? [{ name, value, start: num(x?.start), kind: str(x?.kind) }]
        : []
    }),
    encounters: list(b.encounters).length,
    encounterStatus,
    sessions: {
      count: sessions.length,
      last: sessions[0] ? str(sessions[0].title)?.trim() || null : null,
    },
  }
}

export async function campaignsOf(sql: Sql, accountId: string): Promise<CampaignSummary[]> {
  return (await bodies(sql, 'campaigns', accountId))
    .map(summarizeCampaign)
    .filter((c): c is CampaignSummary => c !== null)
}

// ---- Cards ---------------------------------------------------------------------------------

export const sheetUrl = (id: string) => `${SITE}/build/#/c/${id}`
export const campaignUrl = (id: string) => `${SITE}/campaigns/#/g/${id}`

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Who isn't signed up yet: how to link their Discord to duality.town. */
export function noAccountCard(): Card {
  return {
    accent: ACCENT.error,
    blocks: [
      {
        kind: 'text',
        content: `${title('No Duality.town account yet', [])}\nSign in on Duality.town with this Discord account, and your saved characters and campaigns show up here.`,
      },
      {
        kind: 'buttons',
        buttons: [{ label: 'Sign in on Duality.town', url: `${SITE}/auth/sign-in/` }],
      },
    ],
  }
}

export function meCard(
  account: Account,
  characters: CharacterSummary[],
  campaigns: CampaignSummary[],
): Card {
  const lines = (xs: string[], none: string) => (xs.length ? xs.join('\n') : none)
  const blocks: Block[] = [
    {
      kind: 'text',
      content: title(account.name ?? 'Your account', [
        'Duality.town account',
        plural(characters.length, 'character'),
        plural(campaigns.length, 'campaign'),
      ]),
    },
    { kind: 'separator' },
    {
      kind: 'text',
      content: `### Characters\n${lines(
        characters
          .slice(0, 15)
          .map(
            (c) =>
              `- [${c.name}](${sheetUrl(c.id)}) · Level ${c.level}${c.calling ? ` ${c.calling}` : ''}`,
          ),
        'None saved yet. Make one in the Builder.',
      )}`,
    },
    {
      kind: 'text',
      content: `### Campaigns\n${lines(
        campaigns
          .slice(0, 15)
          .map(
            (g) =>
              `- [${g.name}](${campaignUrl(g.id)}) · ${plural(g.party.length, 'player')}${g.fear === null ? '' : ` · Fear ${g.fear}`}`,
          ),
        'None yet.',
      )}`,
    },
    {
      kind: 'buttons',
      buttons: [
        { label: 'Builder', url: `${SITE}/build/` },
        { label: 'Campaigns', url: `${SITE}/campaigns/` },
      ],
    },
  ]
  return { accent: ACCENT.plum, blocks }
}

const MAX_HOPE = 6
const TRAIT_NAMES = TRAITS.map(cap)

function weaponLine(slot: string, w: NonNullable<Derived['primary']>): string {
  const attack = w.attackBonus ? ` (${signed(w.attackBonus)} to hit)` : ''
  return `**${slot}** ${w.slug ? `[${w.name}](${SITE}/2.0/weapons/${w.slug}/)` : w.name} · ${cap(w.trait)} · ${w.range} · ${w.damage} ${w.type.slice(0, 3)}${attack}`
}

/** The sheet, as close to the Builder's as Discord allows: every number a player looks up at the table. */
export function characterCard(c: CharacterSummary): Card {
  const s = c.sheet
  const meta = [`Level ${c.level}${c.calling ? ` ${c.calling}` : ''}`, c.heritage, s?.pronouns]
  if (!s) {
    const traits = c.traits.map(([t, v]) => `${cap(t)} ${signed(v)}`).join(' · ')
    return {
      accent: ACCENT.gold,
      blocks: [
        { kind: 'text', content: title(c.name, meta) },
        ...(traits ? [{ kind: 'text' as const, content: `**Traits** ${traits}` }] : []),
        { kind: 'buttons', buttons: [{ label: 'Open the sheet', url: sheetUrl(c.id) }] },
      ],
    }
  }
  const d = s.derived
  const p = s.play
  const header = [
    title(c.name, meta),
    stats([
      ['Evasion', d.evasion?.value],
      ['Armor', d.armorScore.value],
      ['Proficiency', d.proficiency],
      ['Spellcast', d.spellcastTrait ? cap(d.spellcastTrait) : null],
    ]),
  ].join('\n')
  const minor = Math.max(1, d.major.value - 1)
  const tracks = [
    `**Damage** Minor 1–${minor} · Major ${d.major.value}–${d.severe.value - 1} · Severe ${d.severe.value}+`,
    ...(d.hp ? [`**Hit Points** ${track(p.hp, d.hp.value)}`] : []),
    `**Stress** ${track(p.stress, d.stress.value)}`,
    ...(d.armorScore.value ? [`**Armor Slots** ${track(p.armor, d.armorScore.value)}`] : []),
    `**Hope** ${track(p.hope, MAX_HOPE, '◆', '◇')}`,
    ...(p.conditions.length ? [`**Conditions** ${p.conditions.join(', ')}`] : []),
  ].join('\n')
  const traits = TRAITS.map((t, i) => {
    const v = d.traits[t]?.value
    return v === undefined ? null : `${TRAIT_NAMES[i]}\u00a0\`${signed(v)}\``
  }).filter(Boolean)
  const gold = [
    p.gold.chest ? plural(p.gold.chest, 'chest') : '',
    p.gold.bags ? plural(p.gold.bags, 'bag') : '',
    p.gold.handfuls ? plural(p.gold.handfuls, 'handful') : '',
  ].filter(Boolean)
  const kit = [
    ...(traits.length ? [`**Traits** ${traits.join(' · ')}`] : []),
    ...(d.experiences.length
      ? [`**Experiences** ${d.experiences.map((x) => `${x.name} ${signed(x.value)}`).join(' · ')}`]
      : []),
    ...(d.primary ? [weaponLine('Primary', d.primary)] : []),
    ...(d.secondary ? [weaponLine('Secondary', d.secondary)] : []),
    d.armor
      ? `**Armor** [${d.armor.name}](${SITE}/2.0/armor/${d.armor.slug}/) · Base ${d.armor.baseScore}`
      : '**Armor** None',
    ...(d.loadout.length
      ? [
          `**Loadout** ${d.loadout
            .map((k) => `[${k.name}](${urlOf({ collection: 'domain-cards', slug: k.slug })})`)
            .join(' · ')}`,
        ]
      : []),
    ...(gold.length ? [`**Gold** ${gold.join(', ')}`] : []),
  ].join('\n')
  const head: Block = s.portrait
    ? { kind: 'section', content: header, thumbnail: s.portrait }
    : { kind: 'text', content: header }
  return {
    accent: ACCENT.gold,
    blocks: [
      head,
      { kind: 'separator' },
      { kind: 'text', content: tracks },
      { kind: 'separator' },
      { kind: 'text', content: kit },
      { kind: 'buttons', buttons: [{ label: 'Open the sheet', url: sheetUrl(c.id) }] },
    ],
  }
}

const MAX_FEAR = 12

export function campaignCard(g: CampaignSummary): Card {
  const done = g.encounterStatus.done ?? 0
  const running = g.encounterStatus.running ?? 0
  const planned = g.encounterStatus.planned ?? 0
  const head = [
    title(g.name, ['Campaign', plural(g.party.length, 'player')]),
    ...(g.pitch ? [`*${g.pitch}*`] : []),
  ].join('\n')
  const lines = [
    ...(g.fear === null ? [] : [`**Fear** ${track(g.fear, MAX_FEAR, '◆', '◇')}`]),
    ...(g.members.length
      ? [
          `**Party** ${g.members.map((m) => (m.level ? `${m.name} (${m.level})` : m.name)).join(' · ')}`,
        ]
      : []),
    `**Encounters** ${
      g.encounters
        ? [running && `${running} running`, planned && `${planned} planned`, done && `${done} done`]
            .filter(Boolean)
            .join(' · ')
        : 'None yet'
    }`,
    ...(g.sessions.count
      ? [`**Sessions** ${g.sessions.count}${g.sessions.last ? ` · last: ${g.sessions.last}` : ''}`]
      : []),
  ]
  const blocks: Block[] = [
    { kind: 'text', content: head },
    { kind: 'separator' },
    { kind: 'text', content: lines.join('\n') },
  ]
  if (g.countdowns.length)
    blocks.push({
      kind: 'text',
      content: `**Countdowns**\n${g.countdowns
        .map(
          (c) =>
            `- ${c.name} · ${c.start ? `${c.value} of ${c.start}` : c.value}${c.kind && c.kind !== 'standard' ? ` · ${cap(c.kind)}` : ''}`,
        )
        .join('\n')}`,
    })
  blocks.push({
    kind: 'buttons',
    buttons: [{ label: 'Open the campaign', url: campaignUrl(g.id) }],
  })
  return { accent: ACCENT.fear, blocks }
}
