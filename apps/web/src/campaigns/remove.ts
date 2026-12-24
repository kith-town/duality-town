import { allCharacters } from '../builder/store'
import { ask } from '../lib/ask'
import { stamp } from '../table/seat'
import type { Campaign } from './campaign'
import { deleteCampaign } from './store'
import { campaignSync } from './sync'

/** Deletes a campaign once its GM is sure, and says whether it did. */
export async function removeCampaign(c: Campaign): Promise<boolean> {
  const sure = await ask({
    heading: `Delete ${c.name || 'this untitled campaign'}?`,
    message: `Its encounters, notes and homebrew go with it${
      campaignSync.goesFromAccount(c.id) ? ', and any players lose their seats' : ''
    }. It cannot be undone.`,
    confirmLabel: 'Delete campaign'
  })
  if (!sure) return false
  deleteCampaign(c.id)
  // The GM's own characters in it stay in the Builder, in no campaign.
  for (const x of allCharacters()) if (x.campaign?.id === c.id) stamp(x.id, null)
  return true
}
