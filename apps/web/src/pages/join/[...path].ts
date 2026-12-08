import { env } from 'cloudflare:workers'
import type { APIRoute } from 'astro'
import { d1Sql } from '../../server/db'
import type { Env } from '../../server/env'
import { invitePage } from '../../server/invitePage'

/** `/join/<invite>/`, a campaign invite with the campaign's name in its link preview (`src/server/invitePage.ts`). */
export const prerender = false

export const ALL: APIRoute = async ({ request }) => {
  const res = await invitePage(request, d1Sql((env as unknown as Env).SHARED))
  return res ?? new Response('Not found', { status: 404 })
}
