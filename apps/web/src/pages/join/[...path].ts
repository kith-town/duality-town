import type { APIRoute } from 'astro'
import { invitePage } from '../../server/invitePage'

/** `/join/<invite>/`, an older invite link, sent on to the join screen (`src/server/invitePage.ts`). */
export const prerender = false

export const ALL: APIRoute = async ({ request }) =>
  invitePage(request) ?? new Response('Not found', { status: 404 })
