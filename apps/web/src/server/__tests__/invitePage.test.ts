import { describe, expect, it } from 'bun:test'
import { invitePage } from '../invitePage'
import { testSql } from './db'

/** The invite link's page (`src/server/invitePage.ts`): what a chat app's preview reads. */

const ORIGIN = 'https://duality.town'
const INVITE = 'Gfd3TAI2bGKWeKXNVb34D3Ui'

function world(name = 'The <Marlowe> Run') {
  const sql = testSql()
  sql.sqlite.exec(
    "insert into accounts (account_id, discord_id, created_at, updated_at) values ('gm', '1', 0, 0)",
  )
  sql.sqlite
    .query(
      `insert into live_tables (id, owner_id, campaign_id, invite, name, gm_name, created_at)
       values ('t1', 'gm', 'camp1', ?, ?, 'Morgan', 0)`,
    )
    .run(INVITE, name)
  const get = (path: string, method = 'GET') =>
    invitePage(new Request(`${ORIGIN}${path}`, { method }), sql)
  return { get }
}

describe('an invite link', () => {
  it('names the campaign and the GM in its preview, escaped', async () => {
    const res = await world().get(`/join/${INVITE}/`)
    expect(res?.status).toBe(200)
    const html = (await res?.text()) ?? ''
    expect(html).toContain(
      '<meta property="og:title" content="Join The &lt;Marlowe&gt; Run · Duality.town">',
    )
    expect(html).toContain('Morgan invited you to play in The &lt;Marlowe&gt; Run.')
    expect(html).toContain('content="https://duality.town/og/invite.png"')
    expect(html).not.toContain('<Marlowe>')
  })

  it('sends a browser on to the join screen', async () => {
    const html = (await (await world().get(`/join/${INVITE}/`))?.text()) ?? ''
    expect(html).toContain(`location.replace("/campaigns/#/join/${INVITE}")`)
    expect(html).toContain(`url=/campaigns/#/join/${INVITE}`)
  })

  it('names an untitled campaign as such', async () => {
    const html = (await (await world('  ').get(`/join/${INVITE}/`))?.text()) ?? ''
    expect(html).toContain('Join Untitled campaign')
  })

  it('says nothing of any campaign for an invite that is not valid', async () => {
    const res = await world().get('/join/NotARealInviteAtAll0/')
    expect(res?.status).toBe(404)
    const html = (await res?.text()) ?? ''
    expect(html).toContain('not valid any more')
    expect(html).not.toContain('Marlowe')
  })

  it('answers only its own paths and reads', async () => {
    const { get } = world()
    expect(await get('/join/short/')).toBeNull()
    expect(await get('/campaigns/')).toBeNull()
    expect(await get(`/join/${INVITE}/`, 'POST')).toBeNull()
  })
})
