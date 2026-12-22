import { describe, expect, it } from 'bun:test'
import { appMeta, appPage, type Seats } from '../appPage'
import type { Identity } from '../auth/index'
import { CHARACTERS_PATH, handleCharacters } from '../characters'
import { handleShared } from '../shares'
import type { TableRoomStub } from '../tables'
import { testSql } from './db'

/** Addresses inside the apps (`src/server/appPage.ts`), and the public sheet route. */

const ORIGIN = 'https://duality.town'
const RAE: Identity = {
  accountId: 'acct-rae',
  discordId: '1',
  name: 'Rae',
  avatarUrl: null,
  admin: false
}
const TABLE = '0123456789abcdef0123456789abcdef'
const SHELL = `<!doctype html><html><head><title>Character builder · Duality.town</title>
<meta name="description" content="Build a character.">
<meta property="og:site_name" content="Duality.town">
<meta property="og:title" content="Character builder · Duality.town">
<meta property="og:description" content="Build a character.">
<meta property="og:image" content="https://duality.town/og/page/build.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Character builder">
</head><body><div id="app"></div></body></html>`

function world() {
  const sql = testSql()
  for (const [id, discord] of [
    ['acct-rae', '1'],
    ['acct-kit', '2']
  ])
    sql.sqlite
      .query(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)'
      )
      .run(id as string, discord as string)
  sql.sqlite
    .query(
      `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at)
       values (?, 'acct-rae', 'camp1', 'invite-secret-00001', 'The <Marlowe> Run', 'Morgan', 0)`
    )
    .run(TABLE)
  sql.sqlite.exec(
    `insert into table_seats (table_id, account_id, joined_at) values ('${TABLE}', 'acct-kit', 0)`
  )
  const save = async (body: object & { id: string }) =>
    handleCharacters(
      new Request(`${ORIGIN}${CHARACTERS_PATH}/${body.id}`, {
        method: 'PUT',
        headers: { origin: ORIGIN },
        body: JSON.stringify(body)
      }),
      sql,
      async () => RAE,
      1000
    )
  const shells: string[] = []
  let viewer: string | null = null
  const seats: Seats = {
    who: async () => viewer,
    // Kit brought Marlowe to the table.
    rooms: () =>
      ({
        characterOf: async (a: string) => (a === 'acct-kit' ? 'abcd' : null)
      }) as unknown as TableRoomStub
  }
  const as = (who: string | null) => {
    viewer = who
  }
  const open = async (path: string, method = 'GET', headers: Record<string, string> = {}) =>
    appPage(
      new Request(`${ORIGIN}${path}`, { method, headers }),
      sql,
      async p => {
        shells.push(p)
        return new Response(SHELL, { headers: { 'content-type': 'text/html', etag: '"x"' } })
      },
      seats
    )
  const read = (path: string) => handleShared(new Request(`${ORIGIN}${path}`), sql)
  return { sql, save, open, read, shells, as }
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
  ...extra
})

describe("a sheet's address", () => {
  it('previews the character: name, class, level and heritage, escaped', async () => {
    const w = world()
    await w.save(marlowe())
    for (const path of ['/build/c/abcd/', '/build/c/abcd/level/', '/build/c/abcd']) {
      const res = await w.open(path)
      expect(res?.status).toBe(200)
      const html = (await res?.text()) ?? ''
      expect(html).toContain('<title>Marlowe &lt;the Bold&gt;, Bard · Duality.town</title>')
      expect(html).toContain('Level 3 Elf Bard (Troubadour) of the Ridgeborne.')
      expect(html).toContain('content="https://duality.town/og/character/bard.png"')
      expect(html).toContain('<meta property="og:image:width" content="1200">')
      expect(html).toContain('<meta name="robots" content="noindex">')
      expect(html).toContain('<div id="app"></div>')
      expect(html).not.toContain('secret')
      expect(res?.headers.get('etag')).toBeNull()
    }
    expect(w.shells.every(p => p === '/build/')).toBe(true)
  })

  it("shows the character's own artwork when there is some", async () => {
    const w = world()
    const key = '0b0c6a8e-0000-4000-8000-000000000000.webp'
    await w.save(marlowe({ portrait: { kind: 'upload', key } }))
    const html = (await (await w.open('/build/c/abcd/'))?.text()) ?? ''
    expect(html).toContain(`content="https://duality.town/api/portraits/${key}/"`)
    expect(html).not.toContain('og:image:width')
  })

  it('keeps the Builder preview for a private character or one never saved', async () => {
    const w = world()
    await w.save(marlowe({ private: true }))
    for (const path of ['/build/c/abcd/', '/build/c/zzzz/']) {
      const html = (await (await w.open(path))?.text()) ?? ''
      expect(html).toBe(SHELL)
    }
  })

  it('is read by anyone at /api/sheets/<id>, without notes, unless private', async () => {
    const w = world()
    await w.save(marlowe())
    const res = await w.read('/api/sheets/abcd/')
    expect(res?.status).toBe(200)
    expect(((await (res as Response).json()) as { play: { notes: string } }).play.notes).toBe('')
    await w.save(marlowe({ updatedAt: 9, private: true }))
    expect((await w.read('/api/sheets/abcd/'))?.status).toBe(404)
    expect((await w.read('/api/sheets/ABCD!/'))?.status).toBe(404)
  })
})

describe("a campaign's address", () => {
  it('previews a table with its name, GM and players', async () => {
    const w = world()
    const html = (await (await w.open(`/campaigns/t/${TABLE}/`))?.text()) ?? ''
    expect(html).toContain('<title>The &lt;Marlowe&gt; Run · Duality.town</title>')
    expect(html).toContain('run by Morgan. 1 player at the table.')
    expect(html).toContain('content="https://duality.town/og/campaign.png"')
    expect(html).not.toContain('invite-secret')
    expect(w.shells).toEqual(['/campaigns/'])
  })

  it("names the GM's own campaign once a player sits in it, and an invite", async () => {
    const w = world()
    expect((await appMeta(w.sql, '/campaigns/g/camp1/e/x1/'))?.title).toBe(
      'The <Marlowe> Run · Duality.town'
    )
    const invite = await appMeta(w.sql, '/campaigns/join/invite-secret-00001/')
    expect(invite?.title).toBe('Join The <Marlowe> Run · Duality.town')
    expect(invite?.image).toBe('/og/invite.png')
    expect(await appMeta(w.sql, '/campaigns/g/nope/')).toBeNull()
    // Every campaign has its table from the start: with nobody in it, it is the GM's alone.
    w.sql.sqlite.exec('delete from table_seats')
    expect(await appMeta(w.sql, '/campaigns/g/camp1/')).toBeNull()
  })

  it('leaves the bases, other paths and writes alone', async () => {
    const w = world()
    expect(await w.open('/build/')).toBeNull()
    expect(await w.open('/campaigns/')).toBeNull()
    expect(await w.open('/classes/bard/')).toBeNull()
    expect(await w.open('/build/c/abcd/', 'POST')).toBeNull()
  })

  it("sends someone outside the campaign from a seat's address to the character's own sheet", async () => {
    const w = world()
    for (const path of [`/campaigns/t/${TABLE}/pc/acct-kit/`, '/campaigns/g/camp1/pc/acct-kit/']) {
      w.as(null)
      const out = await w.open(path)
      expect(out?.status).toBe(302)
      expect(out?.headers.get('location')).toBe(`${ORIGIN}/build/c/abcd/`)
      // The GM and the players stay in the campaign's view of it.
      for (const insider of ['acct-rae', 'acct-kit']) {
        w.as(insider)
        expect((await w.open(path))?.status).toBe(200)
      }
    }
    // An empty seat sends nobody anywhere.
    w.as(null)
    expect((await w.open(`/campaigns/t/${TABLE}/pc/acct-rae/`))?.status).toBe(200)
  })

  it("keeps a framed seat's address in Campaigns: the Discord Activity's frame", async () => {
    const w = world()
    w.as(null)
    const out = await w.open(`/campaigns/t/${TABLE}/pc/acct-kit/`, 'GET', {
      'sec-fetch-dest': 'iframe'
    })
    expect(out?.status).toBe(200)
  })
})
