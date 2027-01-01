/** What every new campaign and live table is made with, wherever it starts. */
import type { KithCaller } from 'kithtown/kith/worker'
import { newCampaign } from '../campaigns/campaign'

/** The most campaigns an account holds, and the most it runs with players. */
export const MAX_CAMPAIGNS = 100
export const MAX_TABLES = 100

/** A campaign's id, as the browser makes it. */
export const CAMPAIGN_ID = /^[a-z0-9-]{4,40}$/

export function randomToken(bytes: number): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes))
  return btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}
/** A new live table's id. */
export const tableId = (): string => crypto.randomUUID().replace(/-/g, '')

export const nameOf = (who: Pick<KithCaller, 'name'>) => (who.name ?? '').trim() || 'Someone'

/** A new campaign's body, as the Campaigns app makes one. */
export const campaignBody = (id: string, name: string, now: number) =>
  JSON.stringify({ ...newCampaign(id), name, createdAt: now, updatedAt: now })
