import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import { identityOf } from '../../../server/auth/index'
import { handleCampaigns } from '../../../server/campaigns'
import { d1Sql } from '../../../server/db'
import type { Env } from '../../../server/env'
import { tableRooms } from '../../../server/table/rooms'

/** `/api/campaigns*`, answered by the Worker at request time (`src/server/campaigns.ts`). */
export const prerender = false

export const ALL: APIRoute = async ({ request, locals }) => {
  const e = env as unknown as Env
  const sql = d1Sql(e.SHARED)
  const res = await handleCampaigns(
    request,
    sql,
    r => identityOf(r, sql),
    tableRooms,
    Date.now(),
    e.KITH,
    work => locals.cfContext.waitUntil(work)
  )
  return res ?? new Response('Not found', { status: 404 })
}
