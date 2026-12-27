/**
 * This site's copy of a campaign that Kith.town keeps (docs/adr/006-kith-managed-tables.md):
 * who runs it and plays in it, its name, its invite and Kith.town's channel for it. Every
 * change is made on Kith.town first (`./kithChange.ts`), which sends the campaign whole, with
 * a number, after each (`KithSite.campaign`). `takeCopy` is the one way in: a copy with a
 * higher number than the one held replaces it, any other is let go, so copies may come twice
 * or out of order.
 *
 * A copy is stored first and then settled: written on the rows and into the room, each write
 * only while no newer copy is held. Cut off part way, the same steps are done again when Kith
 * sends it again, which it does until this answers with the number.
 */

import type { CampaignCopy, CampaignPerson, CopyAnswer } from 'kithtown/client'
import { accountForKith, accountsOfKith, campaignCopyOf } from 'kithtown/kith/worker'
import { reportError } from 'kithtown/worker/errors'
import { type Identity, KITH_PEOPLE } from './auth/index'
import type { Sql } from './db'
import { bindKithChannel } from './kithChannel'
import { kept } from './kithName'
import { PERSON } from './kithSeats'
import { marks } from './kithSite'
import { beingMade } from './kithStart'
import { nameable } from './kithTable'
import { campaignBody, randomToken } from './newTable'
import { type TableRooms, wake } from './tables'

type Row = {
  table_id: string
  link: string
  number: number
  copy: string
  before: string | null
  settled: number
  invite: string | null
}
/** The copy a table here has. */
export type Held = Omit<Row, 'copy' | 'before'> & {
  copy: CampaignCopy
  before: CampaignCopy | null
}

/** Whether a copy with this number (`?, ?`: the table, the number) is the newest one held. */
const LATEST = 'exists (select 1 from kith_copies where table_id = ? and number = ?)'
/** How many newer copies may land while one is settled before Kith is left to send again. */
const MAX_ROUNDS = 5

export async function heldCopy(sql: Sql, tableId: string): Promise<Held | null> {
  const row = await sql.first<Row>(
    `select table_id, link, number, copy, before, settled, invite from kith_copies
     where table_id = ?`,
    tableId
  )
  return (
    row && {
      ...row,
      copy: JSON.parse(row.copy) as CampaignCopy,
      before: row.before === null ? null : (JSON.parse(row.before) as CampaignCopy)
    }
  )
}

/** The live table a copy is of, its campaign not deleted: linked to that Kith campaign, or its GM's and to none. */
async function tableOf(sql: Sql, copy: CampaignCopy): Promise<string | null> {
  const gms = await accountsOfKith(sql, copy.gm, KITH_PEOPLE)
  const row = await sql.first<{ id: string }>(
    `select t.id from live_tables t left join kith_copies k on k.table_id = t.id
     where t.campaign_id = ?
       and (t.kith_campaign_id = ? or (t.kith_campaign_id is null and t.kith_asked_id is not ''
         and t.owner_id in (${marks(gms.length + 1)})))
       and not exists (select 1 from campaigns c where c.account_id = t.owner_id
         and c.id = t.campaign_id and c.deleted_at is not null)
     order by k.table_id is null, t.kith_campaign_id is null, t.created_at, t.id limit 1`,
    copy.siteCampaignId,
    copy.campaignId,
    '',
    ...gms
  )
  if (row === null && (await beingMade(sql, gms, copy.siteCampaignId)))
    throw new Error('that campaign is being made just now: send it again')
  return row?.id ?? null
}

/**
 * `KithSite.campaign`, and what Kith answers a change with: keep the copy if it is newer than
 * the one here, and answer the number this site then has. `gone`: there is no such campaign
 * here any more, and Kith unlinks it.
 */
export async function takeCopy(
  sql: Sql,
  rooms: TableRooms,
  raw: unknown,
  now: number = Date.now()
): Promise<CopyAnswer> {
  const copy = campaignCopyOf(raw)
  if (copy === null) throw new Error('not a copy of a campaign')
  const id = await tableOf(sql, copy)
  if (id === null) return { gone: true }
  const taken = await sql.first(
    `insert into kith_copies (table_id, link, number, kith_campaign_id, copy, taken_at)
     values (?, ?, ?, ?, ?, ?)
     on conflict (table_id) do update set before = kith_copies.copy, link = excluded.link,
       number = excluded.number, kith_campaign_id = excluded.kith_campaign_id,
       copy = excluded.copy, taken_at = excluded.taken_at
     where excluded.number > kith_copies.number returning number`,
    id,
    copy.link,
    copy.number,
    copy.campaignId,
    JSON.stringify(copy),
    now
  )
  if (taken === null) {
    const held = await heldCopy(sql, id)
    if (held && held.settled >= held.number) return { number: held.number }
  }
  const settled = await settle(sql, rooms, id, now)
  return settled === null ? { gone: true } : { number: settled.number }
}

/**
 * Write the newest copy of table `id` on the rows and into the room, again if a newer one
 * lands meanwhile. Done twice, the second changes nothing: what it `changed` was amiss. Null
 * when the table has no copy.
 */
export async function settle(
  sql: Sql,
  rooms: TableRooms,
  id: string,
  now: number = Date.now()
): Promise<{ number: number; changed: string[] } | null> {
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const held = await heldCopy(sql, id)
    if (held === null) return null
    const { changed, waiting } = await write(sql, rooms, held, now)
    const done = await sql.first(
      `update kith_copies set settled = number, waiting = ? where table_id = ? and number = ?
       returning number`,
      JSON.stringify(waiting),
      id,
      held.number
    )
    if (done !== null) return { number: held.number, changed }
  }
  throw new Error('newer copies kept arriving: send it again')
}

async function write(sql: Sql, rooms: TableRooms, held: Held, now: number) {
  const { copy, number, table_id: id } = held
  const latest = [id, number] as const
  const changed: string[] = []
  const did = (what: string, row: unknown) => {
    if (row !== null && !changed.includes(what)) changed.push(what)
  }

  await sql.run(
    `update live_tables set kith_campaign_id = ?
     where id = ? and kith_campaign_id is not ? and ${LATEST}`,
    copy.campaignId,
    id,
    copy.campaignId,
    ...latest
  )
  const owner = await handOn(sql, held, now)
  if (owner.moved) changed.push('gm')

  const name = kept(copy.name)
  did(
    'name',
    await sql.first(
      `update live_tables set name = ? where id = ? and name <> ? and ${LATEST} returning id`,
      name,
      id,
      name,
      ...latest
    )
  )
  // Newer than the copy it changes, as a device's own save is, so every device takes it.
  did(
    'name',
    await sql.first(
      `update campaigns set updated_at = max(updated_at + 1, ?1),
         body = json_set(body, '$.name', ?2, '$.updatedAt', max(updated_at + 1, ?1))
       where account_id = ?3 and id = ?4 and deleted_at is null and json_valid(body)
         and json_extract(body, '$.name') is not ?2
         and exists (select 1 from kith_copies where table_id = ?5 and number = ?6) returning id`,
      now,
      name,
      owner.id,
      copy.siteCampaignId,
      ...latest
    )
  )

  const { seated, waiting } = await seats(sql, held, owner.id, now)
  if (seated) changed.push('players')
  await wake(sql, id, rooms)
  const gm = await sql.first<{ name: string }>(
    'select gm_name as name from live_tables where id = ?',
    id
  )
  const players = await sql.all<{ accountId: string; name: string | null }>(
    `select s.account_id as "accountId", a.name from table_seats s
       join accounts a on a.account_id = s.account_id where s.table_id = ? order by s.joined_at`,
    id
  )
  await rooms(id).keep({
    number,
    name,
    gm: { accountId: owner.id, name: gm?.name ?? 'Someone' },
    players: players.map(p => ({
      accountId: p.accountId,
      name: (p.name ?? '').trim() || 'Someone'
    }))
  })

  // Kith made a new invite: this site's own old one stops with the one it replaced.
  if (copy.invite !== null && copy.invite !== held.invite) {
    if (held.invite !== null)
      await sql.run(
        `update live_tables set invite = ? where id = ? and ${LATEST}`,
        randomToken(18),
        id,
        ...latest
      )
    await sql.run(
      'update kith_copies set invite = ? where table_id = ? and number = ?',
      copy.invite,
      ...latest
    )
  }
  const same = JSON.stringify(held.before?.channel) === JSON.stringify(copy.channel)
  await bindKithChannel(
    sql,
    { id, owner_id: owner.id, campaign_id: copy.siteCampaignId },
    copy.channel,
    { now, number, again: held.settled === number || same }
  )
  if (copy.shown)
    await sql.run(
      `delete from kith_away where kith_campaign_id = ? and ${LATEST}`,
      copy.campaignId,
      ...latest
    )
  else {
    await sql.run(
      `insert into kith_away (kith_campaign_id, away_at) select ?, ? where ${LATEST}
       on conflict do nothing`,
      copy.campaignId,
      now,
      ...latest
    )
    await rooms(id).sendAway()
  }
  return { changed, waiting }
}

/**
 * Table `id` is `to`'s to run, with all that is kept of its campaign under `from`
 * (`live_tables_handed_on`). `number`: only while the newest copy held is that one.
 */
export async function handTable(
  sql: Sql,
  a: {
    id: string
    from: string
    to: string
    gmName: string
    name: string
    now: number
    number?: number
  }
): Promise<void> {
  const table = await sql.first<{ campaign_id: string }>(
    'select campaign_id from live_tables where id = ? and owner_id = ?',
    a.id,
    a.from
  )
  if (table === null) return
  const campaignId = table.campaign_id
  const [when, ...latest] = a.number === undefined ? ['true'] : [LATEST, a.id, a.number]
  // Kept only on the old GM's device, there is nothing to hand on: theirs starts empty.
  await sql.run(
    `insert into campaigns (account_id, id, body, updated_at, deleted_at)
     select ?, ?, ?, ?, null where ${when} and not exists (select 1 from campaigns
       where account_id = ? and id = ? and deleted_at is null)
     on conflict (account_id, id) do update set body = excluded.body,
       updated_at = excluded.updated_at, deleted_at = null where campaigns.deleted_at is not null`,
    a.to,
    campaignId,
    campaignBody(campaignId, a.name, a.now),
    a.now,
    ...latest,
    a.from,
    campaignId
  )
  await sql.run(
    `update live_tables set owner_id = ?, gm_name = ? where id = ? and owner_id = ? and ${when}`,
    a.to,
    a.gmName,
    a.id,
    a.from,
    ...latest
  )
}

/** The account that runs it here: the GM's, handed the campaign when it is another's (`live_tables_handed_on`). */
async function handOn(
  sql: Sql,
  { copy, number, table_id: id }: Held,
  now: number
): Promise<{ id: string; moved: boolean }> {
  const table = await sql.first<{ owner_id: string }>(
    'select owner_id from live_tables where id = ?',
    id
  )
  const from = table?.owner_id ?? ''
  const theirs = await accountsOfKith(sql, copy.gm, KITH_PEOPLE)
  if (theirs.includes(from)) return { id: from, moved: false }
  // The one they played with here, if they did.
  const played = await sql.first<{ id: string }>(
    `select account_id as id from table_seats where table_id = ?
       and account_id in (${marks(theirs.length + 1)}) limit 1`,
    id,
    '',
    ...theirs
  )
  const to =
    played?.id ?? theirs[0] ?? (await accountForKith(sql, copy.gm, KITH_PEOPLE, now)).accountId
  const gmName = copy.gm.name.trim() || 'Someone'
  await handTable(sql, { id, from, to, gmName, name: kept(copy.name), now, number })
  return { id: to, moved: true }
}

/** Whether one of these accounts came off the table here (`noteOff`). */
const cameOff = async (sql: Sql, id: string, accounts: readonly string[]): Promise<boolean> =>
  (await sql.first(
    `select 1 from seat_removals where table_id = ? and account_id in (${marks(accounts.length + 1)})`,
    id,
    '',
    ...accounts
  )) !== null

/**
 * The seats as the copy has them: one for each player with an account here, however many they
 * have, and none for anybody else. Somebody with no account here is only `waiting`: none is
 * made for them, and their seat comes with their first sign-in (`comeIn`). Somebody Kith has
 * no name for (an account made ahead) can't be on a copy, so theirs stays. One that has ended
 * seats nobody who came off it here.
 */
async function seats(
  sql: Sql,
  { copy, number, table_id: id }: Held,
  owner: string,
  now: number
): Promise<{ seated: boolean; waiting: CampaignPerson[] }> {
  const here = await sql.all<{ account_id: string; person: string | null }>(
    `select s.account_id, ${PERSON} as person from table_seats s
       join accounts a on a.account_id = s.account_id where s.table_id = ?`,
    id
  )
  const wanted = new Set<string>()
  const waiting: CampaignPerson[] = []
  for (const player of copy.players) {
    const theirs = await accountsOfKith(sql, player, KITH_PEOPLE)
    if (theirs.includes(owner)) continue
    const sits = theirs.find(a => here.some(s => s.account_id === a))
    // One that has ended keeps its roster on Kith.town, so whoever came off here since stays off.
    if (copy.state === 'ended' && sits === undefined && (await cameOff(sql, id, theirs))) continue
    const account = sits ?? theirs[0]
    if (account === undefined) waiting.push(player)
    else wanted.add(account)
  }
  let seated = false
  for (const account of wanted) {
    if (here.some(s => s.account_id === account)) continue
    const row = await sql.first(
      `insert into table_seats (table_id, account_id, joined_at) select ?, ?, ? where ${LATEST}
       on conflict do nothing returning account_id`,
      id,
      account,
      now,
      id,
      number
    )
    seated ||= row !== null
  }
  for (const { account_id: account, person } of here) {
    if (wanted.has(account) || (account !== owner && !nameable(person))) continue
    const row = await sql.first(
      `delete from table_seats where table_id = ? and account_id = ? and ${LATEST}
       returning account_id`,
      id,
      account,
      id,
      number
    )
    seated ||= row !== null
  }
  return { seated, waiting }
}

/** Somebody signed in whom a copy lists without a seat, as they had no account here: seated now. Never throws. */
export async function comeIn(
  sql: Sql,
  rooms: TableRooms,
  me: Pick<Identity, 'accountId' | 'discordId'>
): Promise<void> {
  try {
    const tables = await sql.all<{ id: string }>(
      `select distinct k.table_id as id from kith_copies k, json_each(k.waiting) w
       where k.waiting <> '[]' and (?1 in (json_extract(w.value, '$.discordId'),
           json_extract(w.value, '$.attachedDiscord'), 'account:' || json_extract(w.value, '$.accountId'))
         or exists (select 1 from accounts a where a.account_id = ?2
           and a.central_id = 'kith:' || json_extract(w.value, '$.accountId')))`,
      me.discordId,
      me.accountId
    )
    for (const { id } of tables) await settle(sql, rooms, id)
  } catch (error) {
    reportError(error, { where: 'kith.come-in' })
  }
}

/**
 * Kith no longer has table `id` linked: it is this site's own from now, as it stands. Not asked
 * for again, nor by a copy sent before; `again`, its GM opening it links it as a new one.
 */
export async function unlink(
  sql: Sql,
  rooms: TableRooms,
  id: string,
  { again = false } = {}
): Promise<void> {
  await sql.run('delete from kith_copies where table_id = ?', id)
  await sql.run('delete from discord_channels where kith_table = ?', id)
  await sql.run(
    `update live_tables set kith_asked_id = ?, kith_campaign_id = null
     where id = ? and kith_campaign_id is not null`,
    again ? null : '',
    id
  )
  await rooms(id).letGo()
}
