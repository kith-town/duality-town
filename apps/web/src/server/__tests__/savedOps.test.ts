import { describe, expect, it } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SAVED_OPS_SQL } from 'kithtown/saving/d1'
import { upgrade } from '../../builder/character'
import { isAsked as characterAsked, askWords as characterWords } from '../../builder/whichToKeep'
import { isAsked as campaignAsked, askWords as campaignWords } from '../../campaigns/whichToKeep'
import { isInRoom, nextForTable, unstamped } from '../../table/seat'
import type { Identity } from '../auth/index'
import { handleCampaigns } from '../campaigns'
import { handleCharacters } from '../characters'
import { forGood } from '../savedItems'
import { TableLogic } from '../table/room'
import { roomSql, testSql } from './db'

/** Edits saved through the kit's routes (`src/server/savedItems.ts`), and what this site adds. */

const ORIGIN = 'https://duality.town'
const person = (accountId: string): Identity => ({
  accountId,
  discordId: accountId,
  name: accountId,
  avatarUrl: null,
  admin: false
})
const RAE = person('rae')

function world() {
  const sql = testSql()
  for (const id of ['rae', 'kit'])
    sql.sqlite.run(
      'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)',
      [id, id]
    )
  const save = async (
    list: 'characters' | 'campaigns',
    unitId: string,
    patch: object,
    baseSeq: number | null = null,
    now = 1000
  ) => {
    const op = {
      id: crypto.randomUUID(),
      unitId,
      baseSeq,
      at: now,
      kind: 'manual',
      source: 'page',
      patch
    }
    const request = new Request(`${ORIGIN}/api/${list}/`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify({ ops: [op] })
    })
    const answer =
      list === 'characters'
        ? await handleCharacters(request, sql, async () => RAE, now)
        : await handleCampaigns(
            request,
            sql,
            async () => RAE,
            () => ({}) as never,
            now
          )
    return answer as Response
  }
  return { sql, save }
}
const whole = (id: string, more: object = {}) => ({ id, version: 1, name: 'Mira', ...more })

describe('edits', () => {
  it('are kept in the table the kit asks for', () => {
    const dir = join(import.meta.dir, '../../../migrations')
    const all = readdirSync(dir).map(file => readFileSync(join(dir, file), 'utf8'))
    expect(all.some(text => text.includes(SAVED_OPS_SQL.trim()))).toBe(true)
  })

  it('change what they name and leave the rest, for one account alone', async () => {
    const { sql, save } = world()
    const made = await save('characters', 'abc12345', whole('abc12345', { pronouns: 'she' }))
    expect(made.status).toBe(200)
    const { items } = (await made.json()) as { items: { updatedAt: number }[] }
    const seq = items[0]?.updatedAt ?? 0
    expect((await save('characters', 'abc12345', { name: 'Mirabel' }, seq, 2000)).status).toBe(200)
    expect((await save('characters', 'abc12345', { name: 'Late' }, seq, 3000)).status).toBe(412)
    const rows = await sql.all<{ account_id: string; body: string }>(
      'select account_id, body from characters'
    )
    expect(rows.map(r => [r.account_id, JSON.parse(r.body)])).toEqual([
      ['rae', { ...whole('abc12345', { pronouns: 'she' }), name: 'Mirabel', updatedAt: 2000 }]
    ])
    expect(await sql.all('select list, unit_id from saved_ops')).toHaveLength(2)
  })

  it('go to the new GM with a campaign handed over, and no other’s', async () => {
    const { sql, save } = world()
    for (const id of ['camp-one', 'camp-two'])
      expect((await save('campaigns', id, whole(id, { createdAt: 5 }))).status).toBe(200)
    await save('characters', 'camp-one', whole('camp-one'))
    await sql.run(
      `insert into live_tables (id, owner_id, campaign_id, invite, created_at)
       values ('t', 'rae', 'camp-one', 'an-invite', 0)`
    )
    await sql.run("update live_tables set owner_id = 'kit' where id = 't'")
    expect(
      await sql.all(
        'select account_id, author, list, unit_id from saved_ops order by list, unit_id'
      )
    ).toEqual([
      { account_id: 'kit', author: 'kit', list: 'campaigns', unit_id: 'camp-one' },
      { account_id: 'rae', author: 'rae', list: 'campaigns', unit_id: 'camp-two' },
      { account_id: 'rae', author: 'rae', list: 'characters', unit_id: 'camp-one' }
    ])
  })
})

it('tells the page for good what it must not try again, and leaves the rest', async () => {
  const no = forGood(Response.json({ errorMessage: 'Still linked' }, { status: 409 }))
  expect(no?.status).toBe(422)
  expect(await no?.json()).toEqual({ errorMessage: 'Still linked' })
  expect(forGood(new Response('', { status: 503 }))?.status).toBe(503)
  expect(forGood(null)).toBeNull()
})

it('a live table takes the account’s next copy from a device whose clock runs ahead', () => {
  const room = new TableLogic(roomSql())
  room.open({
    id: 't',
    gm: { accountId: 'gm', name: 'Morgan' },
    name: 'The Vale',
    fear: 0,
    countdowns: []
  })
  room.seat({ accountId: 'rae', name: 'Rae' }, 0)
  const bring = (name: string, updatedAt: number, now: number) =>
    room.apply(
      'rae',
      { type: 'character', character: { ...upgrade(whole('abc12345') as never), name, updatedAt } },
      now
    )
  expect(bring('Ahead', 9_000, 1_000)).toBe('changed')
  expect(bring('Next', 1_500, 1_600)).toBe('changed')
  expect(bring('Old', 1_200, 1_700)).toBe('ignored')
})

it('a live table takes the account’s value once the player keeps that one', () => {
  const c = (hp: number, updatedAt: number) => {
    const mira = upgrade(whole('abc12345') as never)
    return { ...mira, updatedAt, play: { ...mira.play, hp } }
  }
  const sent = unstamped(c(3, 105))
  expect(nextForTable(c(3, 105), c(0, 90), undefined).updatedAt).toBe(105)
  // The room stamped it by its own clock.
  expect(nextForTable(c(1, 100), c(3, 104), sent)).toMatchObject({
    updatedAt: 105,
    play: { hp: 1 }
  })
  // And that settles it: it is neither sent again nor read from the account again.
  expect(isInRoom(c(1, 100), c(1, 105))).toBe(true)
  expect(isInRoom(c(1, 100), c(3, 104))).toBe(false)
  expect(isInRoom(c(1, 106), c(1, 105))).toBe(false)
  // Newer there from the player's other device: this one is the late copy.
  expect(nextForTable(c(1, 100), c(4, 200), sent).updatedAt).toBe(100)
})

describe('which of two values to keep', () => {
  const ask = (path: string[], mine: unknown, theirs: unknown) => ({
    id: 'q',
    unitId: 'nobody',
    path,
    mine,
    theirs,
    was: null,
    at: 0
  })

  it('is asked of marks, names and counts, and not of writing', () => {
    for (const path of [['name'], ['play', 'hp'], ['play', 'gold', 'bags']])
      expect(characterAsked({ path })).toBe(true)
    for (const path of [['description'], ['play', 'notes'], ['levels'], ['play', 'conditions']])
      expect(characterAsked({ path })).toBe(false)
    for (const path of [['name'], ['fear'], ['countdowns', 'c1', 'value']])
      expect(campaignAsked({ path }, 'camp-one')).toBe(true)
    for (const path of [['notes'], ['countdowns', 'c1', 'name'], ['countdowns']])
      expect(campaignAsked({ path }, 'camp-one')).toBe(false)
  })

  it('says what changed and both values', () => {
    expect(characterWords(ask(['play', 'hp'], 3, 0) as never)).toEqual({
      heading: 'Hit Points changed in two places',
      message: 'This character was changed here and somewhere else. Which should it keep?',
      mine: '3 marked',
      theirs: '0 marked'
    })
    expect(characterWords(ask(['name'], '', 'Wren') as never).mine).toBe('none')
    expect(campaignWords(ask(['fear'], 2, 5) as never)).toMatchObject({
      heading: 'Fear changed in two places',
      mine: '2',
      theirs: '5'
    })
  })
})
