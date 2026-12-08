/**
 * Play from a saved sheet in Discord: roll a trait or a weapon, mark Hit
 * Points, Stress, Hope and Armor Slots, take damage, rest, and bind a channel
 * to a campaign so its GM gains the Fear the table's rolls give.
 *
 * The rules are the Builder's own (apps/web/src/builder/rolls.ts, rests.ts and
 * character.ts), so a roll here marks the sheet exactly as the sheet's dice
 * tray does. Every die comes from RANDSUM.
 *
 * What it writes: the player's own character, the campaign bound to the
 * channel (its Fear only), and the binding. Each write bumps `updatedAt`, so
 * the site's sync takes it as the newest edit, and is refused if the row
 * changed since it was read, so a write never undoes an edit it didn't see.
 */
import { roll } from '@randsum/roller'
import {
  type Character,
  clampPlay,
  type Derived,
  derive,
  type Play,
  type SheetWeapon,
  TRAITS,
  type Trait,
  upgrade,
} from '../../web/src/builder/character'
import {
  type Choice,
  type MoveId,
  moveName,
  type Rest,
  takeRest,
} from '../../web/src/builder/rests'
import { type Advantage, gains, rollDamage, rollDuality } from '../../web/src/builder/rolls'
import { MAX_FEAR } from '../../web/src/campaigns/campaign'
import { type Account, type Sql, sheetUrl } from './account'
import { ACCENT, type Block, type Card, die, ROLL_FOOTER, signed, title, track } from './components'
import { accentOf, breakdown, consequence, type DualityResult, headline } from './duality'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** A reply that changes nothing: a title and a line, shown only to whoever asked. */
export type Refusal = { refused: string; why: string }
const refuse = (refused: string, why: string): Refusal => ({ refused, why })
export const isRefusal = (x: unknown): x is Refusal =>
  typeof x === 'object' && x !== null && 'refused' in x

// ---- Characters ------------------------------------------------------------------------------

/** A character as read: `at` is its row's `updated_at`, which a write checks is unchanged. */
export type Loaded = { c: Character; d: Derived; at: number }

function read(body: string, at: number): Loaded | null {
  try {
    const c = upgrade(JSON.parse(body) as Character)
    if (!c || typeof c.id !== 'string' || !c.play) return null
    return { c, d: derive(c), at }
  } catch {
    return null
  }
}

/**
 * One of the account's characters, by id or name; with no pick, the one saved
 * most recently, which is the one a player is most likely playing.
 */
export async function characterOf(
  sql: Sql,
  accountId: string,
  pick: string | null,
): Promise<Loaded | null> {
  const rows = await sql.all<{ id: string; body: string; updated_at: number }>(
    'select id, body, updated_at from characters where account_id = ? and deleted_at is null order by updated_at desc',
    accountId,
  )
  const want = pick?.trim().toLowerCase() || null
  const row = want
    ? (rows.find((r) => r.id === pick) ??
      rows.find((r) => read(r.body, r.updated_at)?.c.name.trim().toLowerCase() === want))
    : rows[0]
  return row ? read(row.body, row.updated_at) : null
}

/** Save a change to the sheet's play state; null when the sheet changed meanwhile. */
async function savePlay(
  sql: Sql,
  accountId: string,
  { c, at }: Loaded,
  patch: Partial<Play>,
): Promise<Loaded | null> {
  const clamped = clampPlay({ ...c, play: { ...c.play, ...patch } })
  const updatedAt = Math.max(Date.now(), (c.updatedAt || 0) + 1, at + 1)
  const next = { ...clamped, updatedAt }
  const changed = await sql.run(
    'update characters set body = ?, updated_at = ? where account_id = ? and id = ? and deleted_at is null and updated_at = ?',
    JSON.stringify(next),
    updatedAt,
    accountId,
    c.id,
    at,
  )
  return changed ? { c: next, d: derive(next), at: updatedAt } : null
}

const STALE = refuse(
  'Your sheet just changed',
  'It was saved from somewhere else a moment ago. Try again.',
)

const noCharacter = (pick: string | null) =>
  refuse(
    'No such character',
    pick
      ? 'Pick one of yours from the list as you type.'
      : 'You have no saved characters yet. Make one in the Builder on Duality.town.',
  )

// ---- Channels and campaigns ----------------------------------------------------------------

export type Binding = { channelId: string; accountId: string; campaignId: string }

/** The campaign a channel is bound to. A database without the table yet reads as unbound. */
export async function bindingOf(sql: Sql, channelId: string | null): Promise<Binding | null> {
  if (!channelId) return null
  try {
    const row = await sql.first<{ account_id: string; campaign_id: string }>(
      'select account_id, campaign_id from discord_channels where channel_id = ?',
      channelId,
    )
    return row ? { channelId, accountId: row.account_id, campaignId: row.campaign_id } : null
  } catch {
    return null
  }
}

type CampaignRow = { body: string; updated_at: number }

async function campaignRow(sql: Sql, accountId: string, id: string) {
  return sql.first<CampaignRow>(
    'select body, updated_at from campaigns where account_id = ? and id = ? and deleted_at is null',
    accountId,
    id,
  )
}

const campaignName = (body: Record<string, unknown>) =>
  (typeof body.name === 'string' && body.name.trim()) || 'Untitled campaign'

export type FearGain = { campaign: string; gained: number; fear: number }

/** Give the bound campaign's GM Fear, up to its 12. Null when the campaign is gone. */
export async function gainFear(sql: Sql, b: Binding, n: number): Promise<FearGain | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const row = await campaignRow(sql, b.accountId, b.campaignId)
    if (!row) return null
    let body: Record<string, unknown>
    try {
      body = JSON.parse(row.body) as Record<string, unknown>
    } catch {
      return null
    }
    const was = typeof body.fear === 'number' ? body.fear : 0
    const fear = Math.max(0, Math.min(MAX_FEAR, was + n))
    const old = typeof body.updatedAt === 'number' ? body.updatedAt : row.updated_at
    const updatedAt = Math.max(Date.now(), old + 1, row.updated_at + 1)
    const changed = await sql.run(
      'update campaigns set body = ?, updated_at = ? where account_id = ? and id = ? and deleted_at is null and updated_at = ?',
      JSON.stringify({ ...body, fear, updatedAt }),
      updatedAt,
      b.accountId,
      b.campaignId,
      row.updated_at,
    )
    if (changed) return { campaign: campaignName(body), gained: fear - was, fear }
  }
  return null
}

const fearLine = (g: FearGain | null) =>
  g
    ? `**${g.campaign}** ${g.gained ? `The GM gains ${g.gained} Fear` : 'Fear is already full'} · Fear ${track(g.fear, MAX_FEAR, '◆', '◇')}`
    : null

/** Manage Channels, as Discord writes the member's permissions: a bit field in a string. */
const MANAGE_CHANNELS = 1n << 4n

export function canManage(permissions: string | undefined): boolean {
  try {
    return permissions !== undefined && (BigInt(permissions) & MANAGE_CHANNELS) !== 0n
  } catch {
    return false
  }
}

export async function bind(
  sql: Sql,
  account: Account,
  place: { channelId: string | null; guildId: string | null; permissions: string | undefined },
  campaignId: string,
): Promise<Card | Refusal> {
  if (!place.channelId || !place.guildId)
    return refuse('Bind it in a server', 'A campaign binds to a channel on a server, not a DM.')
  if (!canManage(place.permissions))
    return refuse('Not allowed here', 'Binding a channel needs the Manage Channels permission.')
  const list = await sql.all<{ id: string; body: string }>(
    'select id, body from campaigns where account_id = ? and deleted_at is null order by updated_at desc',
    account.accountId,
  )
  const want = campaignId.trim().toLowerCase()
  const row =
    list.find((r) => r.id === campaignId) ??
    list.find((r) => {
      try {
        return campaignName(JSON.parse(r.body)).toLowerCase() === want
      } catch {
        return false
      }
    })
  if (!row) return refuse('No such campaign', 'Pick one of yours from the list as you type.')
  const name = campaignName(JSON.parse(row.body))
  try {
    await sql.run(
      `insert into discord_channels (channel_id, guild_id, account_id, campaign_id, created_at)
       values (?, ?, ?, ?, ?)
       on conflict (channel_id) do update set guild_id = excluded.guild_id,
         account_id = excluded.account_id, campaign_id = excluded.campaign_id,
         created_at = excluded.created_at`,
      place.channelId,
      place.guildId,
      account.accountId,
      row.id,
      Date.now(),
    )
  } catch {
    return refuse('Can’t bind yet', 'Binding isn’t set up on Duality.town yet. Try again later.')
  }
  return {
    accent: ACCENT.fear,
    blocks: [
      {
        kind: 'text',
        content: `${title(`This channel plays ${name}`, ['Bound campaign'])}\nA roll with Fear made from a sheet here gives you a Fear, and a rest gives you the Fear the rest calls for. \`/duality unbind\` stops it.`,
      },
    ],
  }
}

export async function unbind(
  sql: Sql,
  account: Account,
  place: { channelId: string | null; permissions: string | undefined },
): Promise<Card | Refusal> {
  const b = await bindingOf(sql, place.channelId)
  if (!b || !place.channelId) return refuse('Nothing to unbind', 'This channel isn’t bound.')
  if (b.accountId !== account.accountId && !canManage(place.permissions))
    return refuse(
      'Not allowed here',
      'Only the campaign’s GM, or someone who can manage the channel, can unbind it.',
    )
  await sql.run('delete from discord_channels where channel_id = ?', place.channelId)
  return {
    accent: ACCENT.error,
    blocks: [
      {
        kind: 'text',
        content: `${title('Unbound', ['This channel'])}\nRolls here no longer give a campaign Fear.`,
      },
    ],
  }
}

// ---- Rolls -----------------------------------------------------------------------------------

export type SheetRoll = {
  /** A trait by name, or the character's Spellcast trait. */
  trait: Trait | 'spellcast' | null
  /** An attack with a weapon on the sheet; `trait` then picks one for "any trait" weapons. */
  weapon: 'primary' | 'secondary' | 'beastform' | null
  /** An Experience by its index or name: it adds its value and costs a Hope. */
  experience: string | null
  advantage: Advantage
  difficulty: number | null
  /** A reaction roll gains no Hope and gives no Fear (SRD 2.0 p.49). */
  reaction: boolean
}

type Ask = {
  label: string
  parts: { label: string; value: number }[]
  damage?: { notation: string; type: string }
}

const kindOf = (w: SheetWeapon) =>
  w.type === 'physical or magic' ? 'phy or mag' : w.type === 'physical' ? 'phy' : 'mag'

/** What the roll adds, as the sheet's dice tray works it out (Sheet.tsx, Wild.tsx). */
function askOf({ c, d }: Loaded, req: SheetRoll): Ask | Refusal {
  if (req.weapon) {
    const w =
      req.weapon === 'primary'
        ? d.primary
        : req.weapon === 'secondary'
          ? d.secondary
          : d.beastAttack
    if (!w)
      return refuse(
        'Nothing to attack with',
        req.weapon === 'beastform'
          ? `${c.name} isn’t in a Beastform.`
          : `${c.name} has no ${req.weapon} weapon equipped.`,
      )
    const own =
      TRAITS.find((t) => t === w.trait) ??
      (w.trait === 'spellcast' ? d.spellcastTrait : undefined) ??
      (req.trait && req.trait !== 'spellcast' ? req.trait : undefined)
    if (!own)
      return refuse(
        'Which trait?',
        `${w.name} attacks with a trait of your choice: add the \`trait\` option.`,
      )
    const mod = d.traits[own]
    if (!mod) return refuse('Trait not set', `${c.name}’s ${cap(own)} isn’t set yet.`)
    return {
      label: `${w.name} attack`,
      parts: [
        { label: cap(own), value: mod.value },
        ...(w.attackBonus ? [{ label: w.feature?.name ?? 'Weapon', value: w.attackBonus }] : []),
      ],
      damage: { notation: w.damage, type: kindOf(w) },
    }
  }
  const spell = req.trait === 'spellcast'
  const t = req.trait === 'spellcast' ? d.spellcastTrait : req.trait
  if (!t)
    return refuse(
      spell ? 'No Spellcast trait' : 'Which trait?',
      spell ? `${c.name} has no Spellcast trait.` : 'Pick a trait to roll.',
    )
  const mod = d.traits[t]
  if (!mod) return refuse('Trait not set', `${c.name}’s ${cap(t)} isn’t set yet.`)
  return {
    label: spell ? `Spellcast Roll (${cap(t)})` : cap(t),
    parts: [{ label: cap(t), value: mod.value }],
  }
}

/** The character's Experiences, as autocomplete lists them. */
export function experiencesOf(d: Derived) {
  return d.experiences.filter((e) => e.name.trim())
}

function experienceOf(d: Derived, pick: string) {
  const list = experiencesOf(d)
  const want = pick.trim().toLowerCase()
  return (
    list.find((e) => String(e.index) === pick) ?? list.find((e) => e.name.toLowerCase() === want)
  )
}

/** Roll from the sheet, mark what the roll gives, and feed a bound campaign its Fear. */
export async function sheetRoll(
  sql: Sql,
  account: Account,
  pick: string | null,
  req: SheetRoll,
  channelId: string | null,
  who: string | null,
): Promise<Card | Refusal> {
  const loaded = await characterOf(sql, account.accountId, pick)
  if (!loaded) return noCharacter(pick)
  const { c, d } = loaded
  const ask = askOf(loaded, req)
  if (isRefusal(ask)) return ask
  const exp = req.experience ? experienceOf(d, req.experience) : null
  if (req.experience && !exp)
    return refuse('No such Experience', `Pick one of ${c.name}’s from the list as you type.`)
  if (exp && c.play.hope < 1)
    return refuse('No Hope to spend', `An Experience costs a Hope, and ${c.name} has none.`)
  const parts = [...ask.parts, ...(exp ? [{ label: exp.name, value: exp.value }] : [])]
  const modifier = parts.reduce((n, p) => n + p.value, 0)

  const r = rollDuality(modifier, req.advantage)
  const gain = gains(r.outcome, req.reaction)
  const spent = exp ? 1 : 0
  const hope = Math.max(0, Math.min(d.hopeMax, c.play.hope - spent + gain.hope))
  const stress = Math.max(0, c.play.stress - gain.stress)
  const changes = [
    ...(exp ? [`Spent a Hope on ${exp.name}`] : []),
    ...(gain.hope
      ? [c.play.hope - spent >= d.hopeMax ? 'Hope is already full' : 'Gained a Hope']
      : []),
    ...(gain.stress && c.play.stress > 0 ? ['Cleared a Stress'] : []),
  ]
  const saved =
    hope === c.play.hope && stress === c.play.stress
      ? loaded
      : await savePlay(sql, account.accountId, loaded, { hope, stress })
  if (!saved) return STALE

  const result: DualityResult = {
    modifier,
    advantage: req.advantage,
    difficulty: req.difficulty,
    hope: r.hope,
    fear: r.fear,
    die: r.die,
  }
  const damage = ask.damage ? rollDamage(ask.damage.notation, r.outcome === 'critical') : null
  const binding = r.outcome === 'fear' && !req.reaction ? await bindingOf(sql, channelId) : null
  const fear = binding ? await gainFear(sql, binding, 1) : null

  const sheet = saved.c.play
  const lines = [
    changes.length ? `**${c.name}** ${changes.join(' · ')}` : `**${c.name}**`,
    `**Hope** ${track(sheet.hope, saved.d.hopeMax, '◆', '◇')}${gain.stress && c.play.stress > 0 ? ` · **Stress** ${track(sheet.stress, saved.d.stress.value)}` : ''}`,
  ]
  const blocks: Block[] = [
    {
      kind: 'text',
      content: title(headline(result), [
        who,
        `${ask.label}${req.reaction ? ' reaction' : ''} roll`,
      ]),
    },
    { kind: 'separator' },
    {
      kind: 'text',
      content: [
        breakdown(result),
        `-# ${parts.map((p) => `${p.label} ${signed(p.value)}`).join(' · ')}`,
        req.reaction
          ? 'A reaction roll gains no Hope and gives the GM no Fear.'
          : consequence(result),
      ].join('\n'),
    },
  ]
  if (damage && ask.damage)
    blocks.push({
      kind: 'text',
      content: `**Damage on a hit** **${damage.total}** ${ask.damage.type} · ${[
        damage.rolled.map((x) => `d${x.sides} ${die(x.value)}`).join(' '),
        ...(damage.flat ? [signed(damage.flat)] : []),
        ...(damage.critical ? [`+${damage.critical} critical`] : []),
      ].join(' · ')}`,
    })
  const campaign = fearLine(fear)
  blocks.push({ kind: 'text', content: [...lines, ...(campaign ? [campaign] : [])].join('\n') })
  blocks.push({ kind: 'buttons', buttons: [{ label: 'Open the sheet', url: sheetUrl(c.id) }] })
  blocks.push(ROLL_FOOTER)
  return { accent: accentOf(result), blocks }
}

// ---- Marks, damage and rests ---------------------------------------------------------------

export type TrackName = 'hp' | 'stress' | 'hope' | 'armor'

const NAMES: Record<TrackName, [string, string]> = {
  hp: ['Hit Point', 'Hit Points'],
  stress: ['Stress', 'Stress'],
  hope: ['Hope', 'Hope'],
  armor: ['Armor Slot', 'Armor Slots'],
}

const noun = (t: TrackName, n: number) => NAMES[t][Math.abs(n) === 1 ? 0 : 1]

function maxOf(d: Derived, t: TrackName): number {
  if (t === 'hp') return d.hp?.value ?? 0
  if (t === 'stress') return d.stress.value
  if (t === 'armor') return d.armorScore.value
  return d.hopeMax
}

/** Every track on the sheet, as the sheet card draws them. */
function tracks({ c, d }: Loaded): string {
  const p = c.play
  return [
    ...(d.hp ? [`**Hit Points** ${track(p.hp, d.hp.value)}`] : []),
    `**Stress** ${track(p.stress, d.stress.value)}`,
    ...(d.armorScore.value ? [`**Armor Slots** ${track(p.armor, d.armorScore.value)}`] : []),
    `**Hope** ${track(p.hope, d.hopeMax, '◆', '◇')}`,
  ].join('\n')
}

/**
 * Mark (positive) or clear (negative) a track. Stress that can't be marked
 * marks a Hit Point instead; the last Stress makes a character Vulnerable and
 * the last Hit Point makes them fall (SRD 2.0 p.50).
 */
export function markPatch(
  { c, d }: Loaded,
  t: TrackName,
  amount: number,
): { patch: Partial<Play>; lines: string[] } | Refusal {
  const max = maxOf(d, t)
  if (max === 0)
    return refuse(
      'Nothing to mark',
      t === 'armor' ? `${c.name} has an Armor Score of 0.` : `${c.name} has no ${noun(t, 2)} yet.`,
    )
  const was = c.play[t]
  const now = Math.max(0, Math.min(max, was + amount))
  const moved = now - was
  const lines: string[] = []
  const patch: Partial<Play> = { [t]: now }
  if (moved > 0) lines.push(`Marked ${moved} ${noun(t, moved)}`)
  else if (moved < 0) lines.push(`Cleared ${-moved} ${noun(t, moved)}`)
  else lines.push(amount > 0 ? `${NAMES[t][1]} already full` : `No ${NAMES[t][1]} to clear`)
  if (t === 'stress' && amount > moved) {
    const hpMax = d.hp?.value ?? 0
    if (c.play.hp < hpMax) {
      patch.hp = c.play.hp + 1
      lines.push('Stress is full, so marked a Hit Point instead')
      if (patch.hp === hpMax)
        lines.push('That was the last Hit Point: they fall and make a death move')
    }
  }
  if (t === 'stress' && moved > 0 && now === max)
    lines.push('That was the last Stress: Vulnerable until a Stress is cleared')
  if (t === 'hp' && moved > 0 && now === max)
    lines.push('That was the last Hit Point: they fall and make a death move')
  return { patch, lines }
}

/** How many Hit Points damage marks (SRD 2.0 p.50), and whether an Armor Slot took one off (p.72). */
export function damageMarks(
  amount: number,
  d: Pick<Derived, 'major' | 'severe'>,
  armor: boolean,
): { hp: number; severity: string; armorUsed: boolean } {
  const severity = amount <= 0 ? 0 : amount >= d.severe.value ? 3 : amount >= d.major.value ? 2 : 1
  const armorUsed = armor && severity > 0
  const hp = armorUsed ? severity - 1 : severity
  return { hp, severity: ['No', 'Minor', 'Major', 'Severe'][severity] ?? 'No', armorUsed }
}

function playCard(
  loaded: Loaded,
  heading: string,
  meta: string,
  lines: string[],
  extra: Block[] = [],
): Card {
  return {
    accent: ACCENT.gold,
    blocks: [
      { kind: 'text', content: `${title(heading, [meta])}\n${lines.join('\n')}` },
      { kind: 'separator' },
      { kind: 'text', content: tracks(loaded) },
      ...extra,
      { kind: 'buttons', buttons: [{ label: 'Open the sheet', url: sheetUrl(loaded.c.id) }] },
    ],
  }
}

export async function mark(
  sql: Sql,
  account: Account,
  pick: string | null,
  t: TrackName,
  amount: number,
): Promise<Card | Refusal> {
  const loaded = await characterOf(sql, account.accountId, pick)
  if (!loaded) return noCharacter(pick)
  if (amount === 0)
    return refuse('Nothing to do', 'Mark a positive number, or clear a negative one.')
  const m = markPatch(loaded, t, amount)
  if (isRefusal(m)) return m
  const saved = await savePlay(sql, account.accountId, loaded, m.patch)
  if (!saved) return STALE
  return playCard(
    saved,
    saved.c.name,
    amount > 0 ? `Marks ${NAMES[t][1]}` : `Clears ${NAMES[t][1]}`,
    m.lines,
  )
}

export async function takeDamage(
  sql: Sql,
  account: Account,
  pick: string | null,
  amount: number,
  armor: boolean,
): Promise<Card | Refusal> {
  const loaded = await characterOf(sql, account.accountId, pick)
  if (!loaded) return noCharacter(pick)
  const { c, d } = loaded
  const free = d.armorScore.value - c.play.armor
  if (armor && free < 1)
    return refuse(
      'No Armor Slot to mark',
      d.armorScore.value
        ? `All of ${c.name}’s Armor Slots are marked.`
        : `${c.name} has an Armor Score of 0.`,
    )
  const dm = damageMarks(amount, d, armor)
  const lines = [
    `${amount} damage against Major ${d.major.value} and Severe ${d.severe.value}: ${dm.severity} damage`,
  ]
  let patch: Partial<Play> = {}
  if (dm.armorUsed) {
    patch.armor = c.play.armor + 1
    lines.push('Marked an Armor Slot to take it down a threshold')
  }
  if (dm.hp > 0) {
    const m = markPatch(loaded, 'hp', dm.hp)
    if (isRefusal(m)) return m
    patch = { ...patch, ...m.patch }
    lines.push(...m.lines)
  } else lines.push('No Hit Points marked')
  const saved = Object.keys(patch).length
    ? await savePlay(sql, account.accountId, loaded, patch)
    : loaded
  if (!saved) return STALE
  return playCard(saved, c.name, `Takes ${amount} damage`, lines)
}

/** The moves the bot offers; Martial Preparation needs the party, which the bot does not see. */
export const MOVE_IDS: Exclude<MoveId, 'martial'>[] = [
  'wounds',
  'stress',
  'armor',
  'prepare',
  'project',
]

/** The GM's Fear from a rest (SRD 2.0 p.52): 1d4, plus the party's size on a long rest. */
function restFear(rest: Rest, partySize: number): { n: number; why: string } {
  const d4 = roll('1d4').total
  return rest === 'short'
    ? { n: d4, why: `1d4 ${die(d4)}` }
    : { n: d4 + partySize, why: `1d4 ${die(d4)} + ${partySize} PCs` }
}

export async function rest(
  sql: Sql,
  account: Account,
  pick: string | null,
  asked: Rest,
  moves: MoveId[],
  channelId: string | null,
): Promise<Card | Refusal> {
  const loaded = await characterOf(sql, account.accountId, pick)
  if (!loaded) return noCharacter(pick)
  const { c, d } = loaded
  const mustBeLong = asked === 'short' && (c.play.shortRests ?? 0) >= 3
  const kind: Rest = mustBeLong ? 'long' : asked
  const choices: Choice[] = moves
    .filter((m) => kind === 'long' || m !== 'project')
    .map((move) => ({ move }))
  if (choices.length < moves.length)
    return refuse('Not on a short rest', 'Work on a Project is a long-rest move.')
  const rolled = takeRest(
    c.play,
    { tier: d.tier, hopeMax: d.hopeMax, companionSlots: d.companion?.stressSlots ?? 0 },
    kind,
    choices,
    () => roll('1d4').total,
  )
  const saved = await savePlay(sql, account.accountId, loaded, rolled.patch)
  if (!saved) return STALE

  const binding = await bindingOf(sql, channelId)
  let gm: string
  if (binding) {
    const row = await campaignRow(sql, binding.accountId, binding.campaignId)
    let party = 1
    try {
      const body = row ? (JSON.parse(row.body) as { party?: unknown[] }) : null
      party = Math.max(1, Array.isArray(body?.party) ? body.party.length : 1)
    } catch {
      // A campaign that can't be read counts one PC.
    }
    const f = restFear(kind, party)
    const gain = await gainFear(sql, binding, f.n)
    gm = gain
      ? `${fearLine(gain)} (${f.why})`
      : 'The bound campaign is gone: `/duality unbind` here.'
  } else
    gm =
      kind === 'short'
        ? '-# The GM gains 1d4 Fear.'
        : '-# The GM gains 1d4 + the number of PCs in Fear, and can advance a long-term countdown.'
  const lines = [
    ...(mustBeLong ? ['Three short rests in a row: this one is a long rest.'] : []),
    ...(choices.length ? [] : ['No downtime moves taken.']),
    ...rolled.lines,
  ]
  return playCard(
    saved,
    c.name,
    `${kind === 'long' ? 'Long' : 'Short'} rest${choices.length ? `: ${choices.map((x) => moveName(x.move, kind)).join(' and ')}` : ''}`,
    lines.map((l) => `- ${l}`),
    [{ kind: 'text', content: gm }, ROLL_FOOTER],
  )
}
