/**
 * A signed-in GM's campaigns, kept in their account (`/api/campaigns`,
 * `src/server/campaigns.ts`) as well as in this browser: see `lib/sync.ts`.
 */
import { createAccountSync } from '../lib/sync'
import { allCampaigns, onLocalChange, replaceCampaigns } from './store'

export const campaignSync = createAccountSync({
  api: '/api/campaigns/',
  listName: 'campaigns',
  deletedKey: 'duality.campaigns.deleted',
  all: allCampaigns,
  replace: replaceCampaigns,
  onLocalChange
})

export const { useSyncStatus } = campaignSync
