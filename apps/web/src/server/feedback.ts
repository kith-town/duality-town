/**
 * The site's "Suggest or report" (`/feedback/`): `POST /api/feedback/` takes a
 * signed-in player's note into the feedback desk (`discord-bot/feedback`, the
 * kit's), where it waits for the hourly sweep (`sweepFeedback`, the Worker's
 * `scheduled`) to email it to feedback@duality.town with no name on it.
 */

import { FEEDBACK_REFUSAL, FEEDBACK_THANKS, feedback, feedbackKind } from 'discord-bot/feedback'
import type { Identity } from 'kithtown/worker/auth'
import type { D1Like } from 'kithtown/worker/d1'
import { type FeedbackMailBinding, feedbackPage } from 'kithtown/worker/feedback'
import { sameOrigin } from './auth/index'

export const FEEDBACK_PATH = '/api/feedback/'

/** The hourly sweep's schedule (`cloudflare.config.ts`'s `triggers`). */
export const FEEDBACK_CRON = '23 * * * *'

/**
 * The page a note names, kept to what an unnamed note may say: an address
 * inside the Builder or Campaigns can hold a private id or an invite, so only
 * the app's own door is named (`/build/`, `/campaigns/`).
 */
export function publicPage(raw: string | undefined): string | null {
  const page = feedbackPage(raw)
  if (page === null) return null
  const app = /^\/(build|campaigns|join|embed)\//.exec(page)
  if (app) return app[1] === 'join' || app[1] === 'embed' ? null : `/${app[1]}/`
  // Elsewhere only the path: never a query, which may carry anything.
  return page.split(/[?#]/)[0] ?? null
}

/** The answer to `POST /api/feedback/`, or `null` for any other request. */
export async function handleFeedback(
  request: Request,
  db: D1Like,
  who: (request: Request) => Promise<Identity | null>,
  now = Date.now()
): Promise<Response | null> {
  const url = new URL(request.url)
  if (url.pathname !== FEEDBACK_PATH) return null
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  // Only this site's own pages may send one, as every other write here.
  if (!sameOrigin(request, url)) return new Response('Forbidden', { status: 403 })
  const identity = await who(request)
  if (identity === null)
    return Response.json({ error: 'Sign in to send feedback.' }, { status: 401 })
  let body: { kind?: unknown; text?: unknown; page?: unknown }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return Response.json({ error: FEEDBACK_REFUSAL.short }, { status: 400 })
  }
  // The Discord id is the sender, so the site and the bot share one day's limit.
  const refusal = await feedback.accept(
    db,
    {
      sender: identity.discordId,
      source: 'site',
      kind: feedbackKind(body.kind),
      text: typeof body.text === 'string' ? body.text : '',
      page: publicPage(typeof body.page === 'string' ? body.page : undefined)
    },
    now
  )
  if (refusal !== null)
    return Response.json(
      { error: FEEDBACK_REFUSAL[refusal] },
      { status: refusal === 'limit' ? 429 : 422 }
    )
  return Response.json({ message: FEEDBACK_THANKS })
}

/** The hourly sweep: waiting notes emailed through `EMAIL`; without it they wait (a week at most). */
export function sweepFeedback(
  env: { SHARED: D1Like; EMAIL?: FeedbackMailBinding; SITE_ENV?: string },
  now = Date.now()
) {
  return feedback.sweep(env.SHARED, env.EMAIL, { now, staging: env.SITE_ENV === 'staging' })
}

/** A leaving account's notes, by either name the desk may know it by. */
export function dropFeedbackOf(db: D1Like, who: Pick<Identity, 'accountId' | 'discordId'>) {
  return feedback.dropOf(db, [who.discordId, who.accountId])
}
