import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import { d1Sql } from '../../../server/db'
import type { Env } from '../../../server/env'
import { handleSheets } from '../../../server/sheets'

/** `/api/sheets/<id>`, a sheet anyone may read, answered by the Worker at request time (`src/server/sheets.ts`). */
export const prerender = false

export const ALL: APIRoute = async ({ request }) => {
  const res = await handleSheets(request, d1Sql((env as unknown as Env).SHARED))
  return res ?? new Response('Not found', { status: 404 })
}
