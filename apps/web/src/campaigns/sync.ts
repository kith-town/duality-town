/**
 * A signed-in GM's campaigns, kept in their account (`/api/campaigns`,
 * `src/server/campaigns.ts`) as well as in this browser: see `lib/savedList.ts`.
 */
import { createAccountList } from '../lib/savedList'
import { forgetAway } from '../table/awayCampaigns'
import { upgrade } from './campaign'
import { forgetAgreed, mergeCampaign } from './roomSync'
import { allCampaigns, onLocalChange, replaceCampaigns, updateCampaign } from './store'
import { isAsked } from './whichToKeep'

export const campaignSync = createAccountList({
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
  asks: isAsked,
  upgrade,
  all: allCampaigns,
  update: updateCampaign,
  replace: replaceCampaigns,
  onLocalChange
})

export const { useSyncStatus } = campaignSync
