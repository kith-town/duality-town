import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import { identityOf } from '../../../server/auth/index'
import { d1Sql } from '../../../server/db'
import type { Env } from '../../../server/env'
import { handleFeedback } from '../../../server/feedback'

/** `/api/feedback/`, answered by the Worker at request time (`src/server/feedback.ts`). */
export const prerender = false

export const ALL: APIRoute = async ({ request }) => {
  const e = env as unknown as Env
  const sql = d1Sql(e.SHARED)
  const res = await handleFeedback(request, e.SHARED, (r) => identityOf(r, sql))
  return res ?? new Response('Not found', { status: 404 })
}
