/**
 * A signed-in GM's campaigns, kept in their account (`/api/campaigns`,
 * `src/server/campaigns.ts`) as well as in this browser: see `lib/sync.ts`.
 */
import { createAccountSync } from '../lib/sync'
import { forgetAway } from '../table/awayCampaigns'
import { upgrade } from './campaign'
import { forgetAgreed, mergeCampaign } from './roomSync'
import { allCampaigns, onLocalChange, replaceCampaigns } from './store'

export const campaignSync = createAccountSync({
  api: '/api/campaigns/',
  listName: 'campaigns',
  deletedKey: 'duality.campaigns.deleted',
  holdingKey: 'duality.campaigns.holding',
  nameOf: c => c.name || 'an unnamed campaign',
  forget: id => {
    forgetAgreed(id)
    forgetAway(id)
  },
  mergeItem: mergeCampaign,
  upgrade,
  all: allCampaigns,
  replace: replaceCampaigns,
  onLocalChange
})

export const { useSyncStatus } = campaignSync
