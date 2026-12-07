/**
 * A player's own duality.town data, found by their Discord id: the account
 * sign-in made (apps/web/migrations/0001_sign_in.sql), its characters and its
 * campaigns. Read only; replies about it are always ephemeral.
 *
 * The bodies are the apps' own JSON (apps/web/src/builder/character.ts,
 * apps/web/src/campaigns/campaign.ts). The bot reads the few fields it shows and
 * tolerates any it doesn't find, so a change there never breaks a reply here.
 */
import { all } from 'daggerheart-reference'
import { ACCENT, type Block, type Card } from './components'
import { SITE } from './reference'

/** The slice of D1 the bot uses, so tests run it on `bun:sqlite`. */
export type Sql = {
  first<Row>(query: string, ...bindings: (string | number | null)[]): Promise<Row | null>
  all<Row>(query: string, ...bindings: (string | number | null)[]): Promise<Row[]>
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
  party: string[]
  fear: number | null
  countdowns: { name: string; value: number }[]
  encounters: number
}

export function summarizeCampaign(b: Body): CampaignSummary | null {
  const id = str(b.id)
  if (!id) return null
  const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : [])
  return {
    id,
    name: str(b.name)?.trim() || 'Untitled campaign',
    party: list(b.party)
      .map((p) => str((p as Body | null)?.name))
      .filter((n): n is string => !!n),
    fear: num(b.fear),
    countdowns: list(b.countdowns).flatMap((c) => {
      const name = str((c as Body | null)?.name)
      const value = num((c as Body | null)?.value)
      return name && value !== null ? [{ name, value }] : []
    }),
    encounters: list(b.encounters).length,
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
const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`)

/** Who isn't signed up yet: how to link their Discord to duality.town. */
export function noAccountCard(): Card {
  return {
    accent: ACCENT.error,
    blocks: [
      {
        kind: 'text',
        content:
          '### No Duality.town account yet\nSign in on Duality.town with this Discord account, and your saved characters and campaigns show up here.',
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
    { kind: 'text', content: `-# DUALITY.TOWN ACCOUNT\n## ${account.name ?? 'Your account'}` },
    {
      kind: 'text',
      content: `### Characters (${characters.length})\n${lines(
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
      content: `### Campaigns (${campaigns.length})\n${lines(
        campaigns
          .slice(0, 15)
          .map((g) => `- [${g.name}](${campaignUrl(g.id)}) · ${g.party.length} in the party`),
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

export function characterCard(c: CharacterSummary): Card {
  const facts = [`Level ${c.level}`, c.calling, c.heritage].filter(Boolean).join(' · ')
  const marks = [
    c.hope === null ? null : `Hope **${c.hope}**`,
    c.hp === null ? null : `Hit Points marked **${c.hp}**`,
    c.stress === null ? null : `Stress marked **${c.stress}**`,
  ].filter(Boolean)
  const traits = c.traits.map(([t, v]) => `${cap(t)} ${signed(v)}`).join(' · ')
  const body = [
    marks.join(' · '),
    traits ? `**Traits:** ${traits}` : '',
    c.experiences.length ? `**Experiences:** ${c.experiences.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n')
  return {
    accent: ACCENT.gold,
    blocks: [
      { kind: 'text', content: `-# CHARACTER\n## ${c.name}\n${facts}` },
      ...(body ? [{ kind: 'text' as const, content: body }] : []),
      { kind: 'buttons', buttons: [{ label: 'Open the sheet', url: sheetUrl(c.id) }] },
    ],
  }
}

export function campaignCard(g: CampaignSummary): Card {
  const lines = [
    g.fear === null ? null : `Fear **${g.fear}**`,
    `${g.encounters} encounter${g.encounters === 1 ? '' : 's'}`,
  ].filter(Boolean)
  const blocks: Block[] = [
    { kind: 'text', content: `-# CAMPAIGN\n## ${g.name}\n${lines.join(' · ')}` },
  ]
  if (g.party.length) blocks.push({ kind: 'text', content: `**Party:** ${g.party.join(', ')}` })
  if (g.countdowns.length)
    blocks.push({
      kind: 'text',
      content: `**Countdowns:** ${g.countdowns.map((c) => `${c.name} (${c.value})`).join(', ')}`,
    })
  blocks.push({
    kind: 'buttons',
    buttons: [{ label: 'Open the campaign', url: campaignUrl(g.id) }],
  })
  return { accent: ACCENT.fear, blocks }
}
