/**
 * A live table run on Kith (docs/adr/006-kith-managed-tables.md): the Kith
 * campaign the GM linked it to, read through Kith's gateway (`KITH`, a service
 * binding) as whoever is looking, and a seated player's answer to its next
 * session. Kith never changes the table: its seats stay this site's. Unbound
 * or unreachable, Kith shows nothing and the table plays on.
 *
 *   - `GET /api/tables/<id>/kith/` → `{ table }`: the Kith table, or null.
 *     With `?again`, a page already open reads it again: a channel another campaign has stays there.
 *   - `GET` also answers `off`: its GM took the table off Kith.town for good.
 *   - `PUT /api/tables/<id>/kith/` `{ link }` → the GM links a Kith table they
 *     run (its kith.town address), or unlinks it (`link` blank or null). With
 *     `off: true` and no link, the GM takes it off Kith.town for good (`kith_off`):
 *     nothing links it again. A new table gets its Kith.town side on its own
 *     (`setUpOnKith`), so the page itself links nothing by hand.
 *   - `GET /api/tables/<id>/kith/safety/` → `{ safety }`: the lines and veils and codes of
 *     conduct Kith.town keeps for it, or null while it isn't there. `POST` with a
 *     `SafetyChange` (a line or veil added or taken off, a suggestion) makes it first.
 *     Never logged: nobody is told who added a line.
 *   - `PUT /api/tables/<id>/kith/hide/` `{ hidden }` → the GM hides the table's
 *     Kith.town section from every page here (`kith_hidden`), or shows it again;
 *     the table stays run on Kith.town. Hidden, `GET` answers `{ table: null, hidden: true, stop }`,
 *     `stop` for a page open from before the stop sign had its own place (`./stop.ts`).
 *   - `PUT /api/tables/<id>/kith/answer/` `{ sessionId, intent }` → in, maybe or
 *     out for the Kith table's next session; answers the table again.
 *
 * When the GM reads or links a Kith table they run and Kith names its Discord
 * channel, that channel is bound to this table's campaign (as `/duality bind`
 * would), so rolls there give the campaign Fear without a second step. Never
 * one the GM let go, nor one bound to another campaign by hand.
 *
 *   - `PUT /api/tables/<id>/kith/character/` `{ characterId }` → a seated player's
 *     character at this table goes on their Kith roster seat: its name, and its
 *     sheet's address unless they made it private. Kith refusing (not a player
 *     there) or away answers `{ synced: false }`; the table plays on.
 */

import {
  type KithBinding,
  KithError,
  type ManagedTable,
  type ManagedTableMissing
} from 'kithtown/client'
import type { CampaignCardWaiting } from 'kithtown/kith/ui/campaign-card'
import {
  answerKithSession,
  KITH_INTENTS,
  type KithIntent,
  KithRefusal,
  kithSafety,
  linkKithTable,
  readKithTable,
  safetyChangeOf,
  siteGateway,
  syncKithSeat
} from 'kithtown/kith/worker'
import { type Identity, json } from './auth/index'
import type { Sql } from './db'
import { notAway, tellKithGone } from './kithAway'
import { tellNames } from './kithName'
import { invitedHere, seatOnKith } from './kithSeats'
import { inviteSeenTo, kithKnows } from './kithTable'

/** What linking, or answering, refuses with. */
export const KITH_REFUSALS = {
  notALink:
    'That is not a Kith.town campaign’s address: copy it from the campaign’s page on kith.town',
  unreachable: 'Kith.town can’t be reached just now: try again in a moment',
  notFound: 'Kith.town has no such campaign you can see',
  notYours: 'Only someone who runs that campaign on Kith.town can link this one to it',
  notLinked: 'This campaign is not linked to Kith.town',
  unmet: 'Kith.town doesn’t have you in this campaign yet: ask your GM for its invite',
  notNext: 'That is not the campaign’s next session on Kith.town',
  off: 'Its GM took this campaign off Kith.town for good',
  cantTakeOff:
    'A campaign can’t be taken off Kith.town, which keeps every campaign. Its GM can hide its Kith.town section instead'
} as const

const CHARACTER_ID = /^[A-Za-z0-9_-]{1,64}$/
/** The longest suggestion, with every character escaped. */
const SAFETY_BODY = 16 * 1024
const SESSION_ID = /^[A-Za-z0-9_-]{1,100}$/

/** Why a table's page has no Kith.town side to show: the kit card's words for it (`waiting`). */
export type KithWhy = Exclude<CampaignCardWaiting, 'loading'>

/** The live table's row, as far as Kith is concerned. */
export type KithRow = {
  id: string
  owner_id: string
  campaign_id: string
  kith_campaign_id: string | null
  /** The Kith table Kith made when this site asked (`setUpOnKith`); '' for a table never to ask. */
  kith_asked_id?: string | null
}

/**
 * Bind the Kith table's Discord channel to this table's campaign, for the GM
 * who runs it on Kith: the row `/duality bind` writes (apps/discord-bot
 * `play.ts`), marked as Kith's (`kith_table`). Two campaigns Kith names one
 * channel for share it: the one its GM opened last has it. One let go here with
 * `/duality unbind` (`channels_let_go`) stays let go, and one bound by hand is
 * left as it is, unless its campaign is deleted or hidden. The channel Kith
 * named before goes. Bound here already, it keeps its date, as the newest is
 * where the table's posts go. Best effort: a table plays on whether or not the
 * channel is bound. `again`, for a page left open, takes it from no other table's,
 * nor one its GM let go in any campaign.
 */
export async function bindKithChannel(
  sql: Sql,
  row: KithRow,
  table: ManagedTable | null,
  now: number = Date.now(),
  again = false
): Promise<void> {
  if (table === null || !table.runs) return
  try {
    if (table.channel === null)
      return void (await sql.run('delete from discord_channels where kith_table = ?', row.id))
    const ours = `discord_channels.account_id = excluded.account_id
      and discord_channels.campaign_id = excluded.campaign_id`
    await sql.run(
      `insert into discord_channels
         (channel_id, guild_id, account_id, campaign_id, created_at, kith_table)
       select ?1, ?2, ?3, ?4, ?5, ?6 where not exists (select 1 from channels_let_go
         where account_id = ?3 and (campaign_id = ?4 or ?7) and channel_id = ?1)
       on conflict (channel_id) do update set guild_id = excluded.guild_id,
         account_id = excluded.account_id, campaign_id = excluded.campaign_id,
         created_at = iif(${ours}, discord_channels.created_at, excluded.created_at),
         kith_table = iif(${ours}, discord_channels.kith_table, excluded.kith_table)
       where (not ?7 or discord_channels.kith_table = ?6)
         and (discord_channels.kith_table is not null
         or exists (select 1 from campaigns c where c.account_id = discord_channels.account_id
           and c.id = discord_channels.campaign_id and c.deleted_at is not null)
         or exists (select 1 from live_tables t where t.owner_id = discord_channels.account_id
           and t.campaign_id = discord_channels.campaign_id and not ${notAway('t')}))`,
      table.channel.channelId,
      table.channel.guildId,
      row.owner_id,
      row.campaign_id,
      now,
      row.id,
      again ? 1 : 0
    )
    // The one Kith named before, once the new one is settled; `again` keeps it until then.
    await sql.run(
      `delete from discord_channels where kith_table = ?1 and channel_id <> ?2
         and (not ?3 or exists (select 1 from discord_channels d
           where d.channel_id = ?2 and d.kith_table = ?1))`,
      row.id,
      table.channel.channelId,
      again ? 1 : 0
    )
  } catch {
    // Not bound this time; the GM can still `/duality bind` by hand.
  }
}

/** Whether the table's GM hid its Kith.town section (`kith_hidden`); it stays run there. */
async function kithHidden(
  sql: Sql,
  row: { owner_id: string; campaign_id: string }
): Promise<boolean> {
  return (
    (await sql.first(
      'select 1 as hidden from kith_hidden where account_id = ? and campaign_id = ?',
      row.owner_id,
      row.campaign_id
    )) !== null
  )
}

/** Whether its GM took live table `row`'s campaign off Kith.town for good (`kith_off`). */
export async function offKith(
  sql: Sql,
  row: { owner_id: string; campaign_id: string }
): Promise<boolean> {
  return (
    (await sql.first(
      'select 1 as off from kith_off where account_id = ? and campaign_id = ?',
      row.owner_id,
      row.campaign_id
    )) !== null
  )
}

/** How long a new table's Kith.town setup waits before its one retry. */
const SETUP_RETRY_MS = 3_000
/** Kith's answers that are worth that retry although under 500: too slow, too many. */
const BUSY = new Set([408, 429])

/**
 * A live table opened here gets its Kith.town side on its own (Jrvs, Dec 16):
 * Kith makes a hidden table for its campaign in the GM's own circle and links it
 * back here (`KithSite.adopt`) at once if they use Kith.town, or the first time
 * they sign in there. Asked when the GM opens a table not on Kith yet, until
 * Kith answers once (`kith_asked_id`), after the answer (`waitUntil`), so opening
 * never waits on Kith; tried twice, and skipped once the table is gone, linked,
 * unlinked by hand or taken off. `pick` is the Kith campaign its GM picked for it
 * (`./kithStart.ts`). Never throws.
 */
export async function setUpOnKith(
  sql: Sql,
  kith: KithBinding | undefined,
  me: Identity,
  { id, pick }: { id: string; pick?: string },
  wait: number = SETUP_RETRY_MS
): Promise<void> {
  if (kith === undefined) return
  if (!(await kithKnows(sql, me.discordId).catch(() => false))) return
  // Its campaign was made on a pick that stopped short of here: still that one, not a new one.
  let picked =
    pick ??
    (
      await sql
        .first<{ pick: string }>(
          `select p.kith_campaign_id as pick from kith_picks p
             join live_tables t on t.owner_id = p.account_id and t.campaign_id = p.campaign_id
           where t.id = ?`,
          id
        )
        .catch(() => null)
    )?.pick
  const client = siteGateway(kith, me.discordId)
  /** The name Kith may have made it with, though its answer never came. */
  let first: string | undefined
  try {
    for (const pause of [0, wait]) {
      if (pause > 0) await new Promise(resolve => setTimeout(resolve, pause))
      // Read again each time: the GM may have renamed it since.
      const row = await sql.first<{
        owner_id: string
        campaign_id: string
        name: string
        made: string | null
      }>(
        `select t.owner_id, t.campaign_id, t.name, coalesce(t.kith_campaign_id, t.kith_asked_id) as made
           from live_tables t where t.id = ? and not exists (select 1 from kith_off o
             where o.account_id = t.owner_id and o.campaign_id = t.campaign_id)`,
        id
      )
      const name = row?.name.trim() ?? ''
      if (row === null || name === '') return
      if (row.made !== null) {
        // Linked before its answer came, and renamed here meanwhile: that waits to be told.
        if (first === undefined || first === name) return
        await sql.run(
          'update live_tables set name_pending = coalesce(name_pending, name) where id = ?',
          id
        )
        return void (await tellNames(kith, sql, me, row.campaign_id))
      }
      first ??= name
      try {
        const { campaignId } = await client.siteCampaign({
          siteCampaignId: row.campaign_id,
          name,
          ...(picked === undefined ? {} : { campaignId: picked })
        })
        // Kept, so taking it off before Kith links it still names Kith's table (`kith_off`),
        // also when the GM took it off while Kith was answering.
        // Renamed here while Kith was making it, when it had none to rename: that waits to be told.
        await sql.run(
          `update live_tables set kith_asked_id = ?1, name_pending =
             iif(name_pending is null and trim(name) != ?2, name, name_pending) where id = ?3`,
          campaignId,
          first,
          id
        )
        await sql.run(
          `update kith_off set kith_campaign_id = coalesce(kith_campaign_id, ?)
           where account_id = ? and campaign_id = ?`,
          campaignId,
          row.owner_id,
          row.campaign_id
        )
        // Deleted here while Kith was making it, when it had none to say was gone.
        const kept = await sql.first(
          'select 1 from live_tables where owner_id = ? and campaign_id = ?',
          row.owner_id,
          row.campaign_id
        )
        if (kept === null) return await tellKithGone(kith, sql, me, campaignId)
        await tellNames(kith, sql, me, row.campaign_id)
        return
      } catch (error) {
        if (!(error instanceof KithError) || error.status >= 500 || BUSY.has(error.status)) continue
        // Refused (another GM's table, a bad name): asking again changes nothing.
        if (picked === undefined || pick !== undefined) return
        // Its pick can't be linked any more (it ended, say): a new one, then, as for any other.
        picked = undefined
        await sql.run(
          'delete from kith_picks where account_id = ? and campaign_id = ?',
          row.owner_id,
          row.campaign_id
        )
      }
    }
  } catch (error) {
    console.warn('[kith] a table’s Kith.town side was not set up', error)
  }
}

async function body(
  request: Request,
  most: number = 4 * 1024
): Promise<Record<string, unknown> | null> {
  const text = await request.text()
  if (text.length > most) return null
  try {
    const x = JSON.parse(text)
    return x !== null && typeof x === 'object' && !Array.isArray(x) ? x : null
  } catch {
    return null
  }
}

/** A kit refusal as this site answers it: its own words, the kit's status. */
function refused(error: unknown): Response {
  if (!(error instanceof KithRefusal)) throw error
  const message =
    error.code === 'kith' ? error.message : KITH_REFUSALS[error.code as keyof typeof KITH_REFUSALS]
  return json({ errorMessage: message }, error.status)
}

/** The Kith table, as `me` sees it there, or why not: Kith away (or none linked), or refusing. */
async function read(
  row: KithRow,
  me: Identity,
  kith: KithBinding | undefined
): Promise<ManagedTable | ManagedTableMissing> {
  if (row.kith_campaign_id === null || kith === undefined) return 'away'
  return readKithTable(siteGateway(kith, me.discordId), row.kith_campaign_id)
}

/** The table to show, null whatever the reason there is none. */
const shown = (got: ManagedTable | ManagedTableMissing): ManagedTable | null =>
  typeof got === 'string' ? null : got

/**
 * What the page is told: the table, or why there is none (`KithWhy`), for the kit's card
 * to say. A table that Kith.town was never to be asked for has nothing to say. `says` is
 * Kith.town's own words for refusing this player a seat.
 */
async function answer(
  sql: Sql,
  row: KithRow,
  got: ManagedTable | ManagedTableMissing,
  me: Identity
) {
  if (typeof got !== 'string') return { table: got }
  if (await offKith(sql, row)) return { table: null, off: true }
  const why: KithWhy | undefined =
    row.kith_campaign_id !== null
      ? got === 'away'
        ? 'away'
        : 'unseated'
      : row.kith_asked_id === ''
        ? undefined
        : 'setup'
  if (why !== 'unseated') return { table: null, ...(why && { why }) }
  const kept = await sql.first<{ refusal: string | null }>(
    `select refusal from kith_seat_asks
     where table_id = ? and account_id = ? and kith_campaign_id = ?`,
    row.id,
    me.accountId,
    row.kith_campaign_id
  )
  return { table: null, why, ...(kept?.refusal && { says: kept.refusal }) }
}

/**
 * `/api/tables/<id>/kith*` for the GM (`isGm`) or a seated player (`seated`):
 * the caller has already found the row and who may open the table.
 */
export async function handleKith(
  request: Request,
  sql: Sql,
  me: Identity,
  row: KithRow,
  sub: string | undefined,
  rights: { isGm: boolean; seated: boolean },
  kith: KithBinding | undefined
): Promise<Response | null> {
  const method = request.method
  if (!rights.isGm && !rights.seated) return json({ errorMessage: 'No such campaign' }, 404)

  if (sub === undefined && method === 'GET') {
    const asked = Date.now()
    let got = await read(row, me, kith)
    // A player seated here whom Kith.town won't show the table to yet (they joined before a
    // seat here was a seat there, or that seat missed), when Kith answered "no such table"
    // rather than not at all: seated there now, so the section shows for every player as
    // for the GM, then read again. Kith seats nobody who left the table or whom its GM
    // took off it.
    // One whose invite here Kith never answered is asked for though the table shows.
    const unseated =
      got === 'refused' ||
      (typeof got !== 'string' && !got.member && (await invitedHere(sql, row.id, me.accountId)))
    if (!rights.isGm && unseated && (await seatOnKith(kith, sql, me, row)))
      got = await read(row, me, kith)
    const table = shown(got)
    if (!rights.isGm && table?.member) await inviteSeenTo(sql, row.id, me.accountId, asked)
    // The campaign opened last has a channel two share, so a page left open takes none back.
    const again = new URL(request.url).searchParams.has('again')
    if (rights.isGm) await bindKithChannel(sql, row, table, Date.now(), again)
    // Hidden by its GM: nobody's page shows it, but it was still read, so its channel stays
    // bound and a player's missing seat is mended.
    if (await kithHidden(sql, row))
      return json({
        table: null,
        hidden: true,
        stop: table !== null && (table.member || table.runs)
      })
    return json(await answer(sql, row, got, me))
  }

  if (sub === undefined && method === 'PUT') {
    if (!rights.isGm) return json({ errorMessage: 'Only the GM can do that' }, 403)
    const b = await body(request)
    if (b === null || (b.link !== null && typeof b.link !== 'string'))
      return json({ errorMessage: KITH_REFUSALS.notALink }, 400)
    const link = typeof b.link === 'string' ? b.link.trim() : ''
    // A GM can't take a table off Kith.town any more (Jrvs, Dec 16: every campaign is kept
    // there), only hide its section (`hide/`). Tables taken off before stay off.
    if (link === '' && b.off === true) return json({ errorMessage: KITH_REFUSALS.cantTakeOff }, 409)
    // A blank link alone (a page open from before) only unlinks, as it did; the table is
    // not asked onto Kith.town again while it stands (`kith_asked_id` keeps what it had).
    if (link === '') {
      await sql.run(
        `update live_tables set kith_asked_id = coalesce(kith_campaign_id, kith_asked_id, ''),
           kith_campaign_id = null where id = ?`,
        row.id
      )
      return json({ table: null })
    }
    if (await offKith(sql, row)) return json({ errorMessage: KITH_REFUSALS.off }, 409)
    let table: ManagedTable
    try {
      table = await linkKithTable(kith, me.discordId, link)
    } catch (error) {
      return refused(error)
    }
    // An unlink for good landing while Kith answered still wins.
    await sql.run(
      `update live_tables set kith_campaign_id = ? where id = ?
           and not exists (select 1 from kith_off where account_id = ? and campaign_id = ?)`,
      table.campaignId,
      row.id,
      row.owner_id,
      row.campaign_id
    )
    if (await offKith(sql, row)) return json({ errorMessage: KITH_REFUSALS.off }, 409)
    await bindKithChannel(sql, row, table)
    return json({ table })
  }

  if (sub === 'hide' && method === 'PUT') {
    if (!rights.isGm) return json({ errorMessage: 'Only the GM can do that' }, 403)
    const b = await body(request)
    if (b === null || typeof b.hidden !== 'boolean')
      return json({ errorMessage: 'Say whether to hide it' }, 400)
    if (b.hidden)
      await sql.run(
        `insert into kith_hidden (account_id, campaign_id, hidden_at) values (?, ?, ?)
         on conflict (account_id, campaign_id) do update set hidden_at = excluded.hidden_at`,
        row.owner_id,
        row.campaign_id,
        Date.now()
      )
    else
      await sql.run(
        'delete from kith_hidden where account_id = ? and campaign_id = ?',
        row.owner_id,
        row.campaign_id
      )
    const got = await read(row, me, kith)
    const table = shown(got)
    await bindKithChannel(sql, row, table)
    if (b.hidden)
      return json({
        table: null,
        hidden: true,
        stop: table !== null && (table.member || table.runs)
      })
    return json(await answer(sql, row, got, me))
  }

  if (sub === 'safety' && (method === 'GET' || method === 'POST')) {
    const change = method === 'POST' ? safetyChangeOf(await body(request, SAFETY_BODY)) : null
    if (method === 'POST' && change === null)
      return json({ errorMessage: 'Write something first, and keep it short' }, 400)
    if (row.kith_campaign_id === null && change === null) return json({ safety: null })
    const ask = () => kithSafety(kith, me.discordId, row.kith_campaign_id, change)
    try {
      return json({ safety: await ask() })
    } catch (error) {
      // Seated here before a seat here was a seat there, as the table's own read mends (above).
      // A 401 is somebody Kith.town has never met.
      const unseated =
        error instanceof KithRefusal &&
        error.code === 'kith' &&
        (error.status === 404 || error.status === 401)
      if (rights.isGm || !unseated) return refused(error)
      // Asked again whatever it says: the page's own table read may have just seated them.
      await seatOnKith(kith, sql, me, row)
    }
    try {
      return json({ safety: await ask() })
    } catch (error) {
      // Never Kith.town's "Sign in first" to somebody signed in here.
      if (error instanceof KithRefusal && error.code === 'kith' && error.status === 401)
        return json({ errorMessage: KITH_REFUSALS.unmet }, 404)
      return refused(error)
    }
  }

  if (sub === 'answer' && method === 'PUT') {
    const b = await body(request)
    const sessionId = b?.sessionId
    const intent = b?.intent
    if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId))
      return json({ errorMessage: KITH_REFUSALS.notNext }, 400)
    if (typeof intent !== 'string' || !KITH_INTENTS.has(intent))
      return json({ errorMessage: 'Say in, maybe or out' }, 400)
    try {
      const table = await answerKithSession(
        kith,
        me.discordId,
        row.kith_campaign_id,
        sessionId,
        intent as KithIntent
      )
      return json({ table })
    } catch (error) {
      return refused(error)
    }
  }

  if (sub === 'character' && method === 'PUT') {
    if (!rights.seated) return json({ errorMessage: 'Only a seated player can do that' }, 403)
    const characterId = (await body(request))?.characterId
    if (typeof characterId !== 'string' || !CHARACTER_ID.test(characterId))
      return json({ errorMessage: 'No such character' }, 400)
    if (row.kith_campaign_id === null) return json({ errorMessage: KITH_REFUSALS.notLinked }, 404)
    const saved = await sql.first<{ body: string }>(
      'select body from characters where account_id = ? and id = ? and deleted_at is null',
      me.accountId,
      characterId
    )
    if (!saved) return json({ errorMessage: 'No such character' }, 404)
    const character = JSON.parse(saved.body) as { name?: unknown; private?: unknown }
    const name = typeof character.name === 'string' ? character.name.trim() : ''
    const sheetUrl =
      character.private === true
        ? null
        : new URL(`/build/c/${characterId}/`, new URL(request.url).origin).href
    return json({
      synced: await syncKithSeat(kith, me.discordId, row.kith_campaign_id, { name, sheetUrl })
    })
  }

  return null
}
