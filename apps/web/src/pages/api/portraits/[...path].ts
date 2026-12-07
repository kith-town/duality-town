import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import { identityOf } from '../../../server/auth/index'
import { d1Sql } from '../../../server/db'
import type { Env } from '../../../server/env'
import { handlePortraits } from '../../../server/portraits'

/** `/api/portraits*`, character artwork, answered by the Worker at request time (`src/server/portraits.ts`). */
export const prerender = false

export const ALL: APIRoute = async ({ request }) => {
  const bindings = env as unknown as Env
  const sql = d1Sql(bindings.SHARED)
  const res = await handlePortraits(request, bindings.PORTRAITS, (r) => identityOf(r, sql))
  return res ?? new Response('Not found', { status: 404 })
}
