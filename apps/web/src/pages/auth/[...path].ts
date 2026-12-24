import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import { handleAuth } from '../../server/auth/index'
import { d1Sql } from '../../server/db'
import type { Env } from '../../server/env'
import { dropFeedbackOf } from '../../server/feedback'
import { letCampaignsGo } from '../../server/kithChange'
import { tableRooms } from '../../server/table/rooms'
import { forgetTables } from '../../server/tables'

/** `/auth/*`, answered by the Worker at request time (`src/server/auth/`). */
export const prerender = false

export const ALL: APIRoute = async ({ request, locals }) => {
  const e = env as unknown as Env
  const sql = d1Sql(e.SHARED)
  const res = await handleAuth(request, {
    sql,
    letCampaignsGo: who => letCampaignsGo({ sql, rooms: tableRooms, kith: e.KITH }, who),
    beforeForget: accountId => forgetTables(sql, accountId, tableRooms),
    discord:
      e.DISCORD_CLIENT_ID && e.DISCORD_CLIENT_SECRET
        ? { clientId: e.DISCORD_CLIENT_ID, clientSecret: e.DISCORD_CLIENT_SECRET }
        : undefined,
    portraits: e.PORTRAITS,
    forgetFeedback: who => dropFeedbackOf(e.SHARED, who),
    kith: e.KITH,
    waitUntil: work => locals.cfContext.waitUntil(work)
  })
  return res ?? new Response('Not found', { status: 404 })
}
