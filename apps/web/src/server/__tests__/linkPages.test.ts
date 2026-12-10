import { describe, expect, it } from 'bun:test'
import type { Identity } from '../auth/index'
import { characterPage, characterText } from '../characterPage'
import { CHARACTERS_PATH, handleCharacters } from '../characters'
import { tablePage } from '../tablePage'
import { testSql } from './db'

/** The links people paste, as a chat app previews them (`characterPage.ts`, `tablePage.ts`). */

const ORIGIN = 'https://duality.town'
const RAE: Identity = { accountId: 'acct-rae', discordId: '1', name: 'Rae', avatarUrl: null }
const TABLE = '0123456789abcdef0123456789abcdef'

function world() {
  const sql = testSql()
  for (const [id, discord] of [
    ['acct-rae', '1'],
    ['acct-kit', '2'],
  ])
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)',
      )
      .run(id as string, discord as string)
  const call = async (method: string, path: string, body?: unknown) =>
    (await handleCharacters(
      new Request(`${ORIGIN}${CHARACTERS_PATH}${path}`, {
        method,
        headers: { origin: ORIGIN },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      sql,
      async () => RAE,
      1000,
    )) as Response
  const page = async (path: string, method = 'GET') =>
    characterPage(new Request(`${ORIGIN}${path}`, { method }), sql)
  return { sql, call, page }
}

const marlowe = (extra: object = {}) => ({
  id: 'abcd',
  version: 1,
  updatedAt: 5,
  name: 'Marlowe <the Bold>',
  levels: [{}, {}],
  class: 'bard',
  subclass: 'troubadour',
  ancestry: 'elf',
  community: 'ridgeborne',
  portrait: null,
  play: { notes: 'secret' },
  ...extra,
})

async function shared(w: ReturnType<typeof world>, c = marlowe()) {
  await w.call('PUT', `/${c.id}`, c)
  return ((await (await w.call('POST', `/${c.id}/share`)).json()) as { token: string }).token
}

describe('a character link', () => {
  it('names the character, their level, heritage and class, escaped', async () => {
    const w = world()
    const token = await shared(w)
    const res = await w.page(`/c/${token}/`)
    expect(res?.status).toBe(200)
    const html = (await res?.text()) ?? ''
    expect(html).toContain(
      '<meta property="og:title" content="Marlowe &lt;the Bold&gt;, Bard · Duality.town">',
    )
    expect(html).toContain('Level 3 Elf Bard (Troubadour) of the Ridgeborne.')
    expect(html).toContain('content="https://duality.town/og/character/bard.png"')
    expect(html).toContain(`location.replace("/build/#/s/${token}")`)
    expect(html).not.toContain('<the Bold>')
    expect(html).not.toContain('secret')
  })

  it("shows the character's own artwork when there is some", async () => {
    const w = world()
    const key = '0b0c6a8e-0000-4000-8000-000000000000.webp'
    const token = await shared(w, marlowe({ portrait: { kind: 'upload', key } }))
    const html = (await (await w.page(`/c/${token}/`))?.text()) ?? ''
    expect(html).toContain(`content="https://duality.town/api/portraits/${key}/"`)
    expect(html).not.toContain('og:image:width')
  })

  it('says only that a private character shows nothing', async () => {
    const w = world()
    const token = await shared(w)
    await w.call('PATCH', '/abcd/share', { private: true })
    const res = await w.page(`/c/${token}/`)
    expect(res?.status).toBe(404)
    const html = (await res?.text()) ?? ''
    expect(html).toContain('private, or no longer shared')
    expect(html).not.toContain('Marlowe')
    expect(html).not.toContain('bard')
  })

  it('falls back to plain words for a character still being made', () => {
    const t = characterText({ id: 'x', name: ' ', class: null, levels: [] })
    expect(t.title).toBe('An unnamed character · Duality.town')
    expect(t.description).toStartWith('Level 1.')
  })

  it('answers only its own paths and reads', async () => {
    const w = world()
    expect(await w.page('/c/short/')).toBeNull()
    expect(await w.page('/classes/bard/')).toBeNull()
    expect(await w.page(`/c/${'a'.repeat(22)}/`, 'POST')).toBeNull()
    expect((await w.page(`/c/${'a'.repeat(22)}/`))?.status).toBe(404)
  })
})

describe('a campaign link', () => {
  function table(name = 'The <Marlowe> Run') {
    const { sql } = world()
    sql.sqlite
      .query(
        `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at)
         values (?, 'acct-rae', 'camp1', 'invite-secret-0001', ?, 'Morgan', 0)`,
      )
      .run(TABLE, name)
    sql.sqlite.exec(
      `insert into table_seats (table_id, account_id, joined_at) values ('${TABLE}', 'acct-kit', 0)`,
    )
    return (path: string, who: string | null = null, method = 'GET') =>
      tablePage(new Request(`${ORIGIN}${path}`, { method }), sql, async () => who)
  }

  it('names the campaign, its GM and its players, and sends a player to the table', async () => {
    const res = await table()(`/t/${TABLE}/`, 'acct-kit')
    expect(res?.status).toBe(200)
    const html = (await res?.text()) ?? ''
    expect(html).toContain(
      '<meta property="og:title" content="The &lt;Marlowe&gt; Run · Duality.town">',
    )
    expect(html).toContain('run by Morgan. 1 player at the table.')
    expect(html).toContain('content="https://duality.town/og/campaign.png"')
    expect(html).toContain(`location.replace("/campaigns/#/t/${TABLE}")`)
    expect(html).not.toContain('invite-secret')
  })

  it('sends the GM to their own campaign', async () => {
    const html = (await (await table()(`/t/${TABLE}/`, 'acct-rae'))?.text()) ?? ''
    expect(html).toContain('location.replace("/campaigns/#/g/camp1")')
  })

  it('says nothing of a table that is gone, and answers only its own paths', async () => {
    const get = table()
    const res = await get(`/t/${'f'.repeat(32)}/`)
    expect(res?.status).toBe(404)
    expect((await res?.text()) ?? '').not.toContain('Marlowe')
    expect(await get('/t/short/')).toBeNull()
    expect(await get(`/t/${TABLE}/`, null, 'POST')).toBeNull()
  })
})
