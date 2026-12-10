import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import { identityOf } from '../../server/auth/index'
import { d1Sql } from '../../server/db'
import type { Env } from '../../server/env'
import { tablePage } from '../../server/tablePage'

/** `/t/<table>/`, a campaign's table with the campaign in its link preview (`src/server/tablePage.ts`). */
export const prerender = false

export const ALL: APIRoute = async ({ request }) => {
  const sql = d1Sql((env as unknown as Env).SHARED)
  const res = await tablePage(
    request,
    sql,
    async (r) => (await identityOf(r, sql))?.accountId ?? null,
  )
  return res ?? new Response('Not found', { status: 404 })
}
