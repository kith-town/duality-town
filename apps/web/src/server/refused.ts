import { CampaignRefusal } from 'kithtown/kith/worker'
import { json } from './auth/index'

/** Do `work` with a campaign: null once done, or the answer that says why not, in the kit's words. */
export async function refusedWith(
  work: () => Promise<unknown>,
  says: (refusal: CampaignRefusal) => string = ({ message }) => message
): Promise<Response | null> {
  try {
    await work()
    return null
  } catch (error) {
    if (!(error instanceof CampaignRefusal)) throw error
    return json({ errorMessage: says(error) }, error.status)
  }
}
