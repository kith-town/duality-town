/**
 * What the Campaigns page asks of `/api/campaigns/start/` (`src/server/kithStart.ts`):
 * whether this GM may start a campaign, linking them to Kith.town, and starting one.
 */
import type { LinkTable } from 'kithtown/kith/ui/react/link-dialog'
import { FOR_ACCOUNT } from '../lib/auth/paths'
import { sessionState } from '../lib/auth/session'
import type { Campaign } from './campaign'

const API = '/api/campaigns/start/'

/** What Kith.town said when it was last asked. */
export type Start = {
  /** They linked their account already. */
  linked: boolean
  /** Kith.town isn't answering: nothing can start. */
  away: boolean
  /** The campaigns they run there that no game site has. */
  tables: readonly LinkTable[]
}

/** It didn't start, in words for the GM. */
export class Refused extends Error {}

/** Nobody is signed in: signing in comes first. */
export class SignedOut extends Error {}

export const UNREACHED =
  'Duality.town can’t be reached just now. Check your connection, then try again.'

/** Longer than the server waits on Kith.town, so a press that hangs can be made again. */
const ANSWER_MS = 45_000

async function call<Answer>(body?: object): Promise<Answer> {
  const session = sessionState()
  const account = session.status === 'signedIn' ? session.account.account : null
  const res = await fetch(API, {
    method: body ? 'POST' : 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(ANSWER_MS),
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(account === null ? {} : { [FOR_ACCOUNT]: account })
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  }).catch(() => {
    throw new Refused(UNREACHED)
  })
  if (res.status === 401) throw new SignedOut()
  const answer = (await res.json().catch(() => null)) as
    | (Answer & { errorMessage?: undefined })
    | { errorMessage?: string }
    | null
  if (!res.ok || answer === null) throw new Refused(answer?.errorMessage ?? UNREACHED)
  return answer as Answer
}

export const readStart = (): Promise<Start> => call<Start>()
export const linkToKith = (): Promise<Start> => call<Start>({ link: true })

/**
 * A new campaign, saved in their account: on the Kith.town campaign they picked, or a new
 * one there. `id` is a new one's: tried again with it, the one already made is answered.
 */
export async function startCampaign(id: string, kithCampaignId: string | null): Promise<Campaign> {
  const body = kithCampaignId === null ? { id } : { kithCampaignId }
  return (await call<{ campaign: Campaign }>(body)).campaign
}

/* ---- The press that sent them to sign in, which reloads the page ---- */

const PRESSED = 'duality.campaigns.starting'
/** Signing in takes a few minutes at most; a press older than that is forgotten. */
const PRESSED_MS = 15 * 60_000

export type Press = 'new' | 'import'

/** Put on the page's address while they sign in, so only coming back from there goes on with the press. */
const CAME_BACK = '?starting'

const atSearch = (search: string) =>
  history.replaceState(history.state, '', `${location.pathname}${search}${location.hash}`)

/** Whether this page was come back to from signing in for a press: said once. */
export function cameBack(): boolean {
  if (location.search !== CAME_BACK) return false
  atSearch('')
  return true
}

export function keepPress(press: Press): void {
  atSearch(CAME_BACK)
  try {
    sessionStorage.setItem(PRESSED, JSON.stringify({ press, at: Date.now() }))
  } catch {
    // Storage is blocked: they press it again.
  }
}

/** The press from before signing in, once: taking it forgets it. */
export function takePress(): Press | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(PRESSED) ?? 'null') as {
      press?: unknown
      at?: unknown
    } | null
    sessionStorage.removeItem(PRESSED)
    if (typeof kept?.at !== 'number' || Date.now() - kept.at > PRESSED_MS) return null
    return kept.press === 'new' || kept.press === 'import' ? kept.press : null
  } catch {
    return null
  }
}
