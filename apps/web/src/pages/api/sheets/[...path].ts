import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import { d1Sql } from '../../../server/db'
import type { Env } from '../../../server/env'
import { handleShared } from '../../../server/shares'

/** `/api/sheets/<id>`, a sheet anyone may read, answered by the Worker at request time (`src/server/shares.ts`). */
export const prerender = false

export const ALL: APIRoute = async ({ request }) => {
  const res = await handleShared(request, d1Sql((env as unknown as Env).SHARED))
  return res ?? new Response('Not found', { status: 404 })
}
