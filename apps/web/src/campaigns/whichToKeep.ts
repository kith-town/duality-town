/** The values of a campaign worth a question when two devices changed one, and how it is put. */
import type { Path } from 'kithtown/saving'
import type { Ask } from 'kithtown/saving/browser'
import type { SaveAskWords } from 'kithtown/ui/save-ask'
import { isLive } from './roomSync'
import { allCampaigns } from './store'

/**
 * For the rest the later edit wins. While its live table is open here nothing is asked: every
 * device takes the table's values.
 */
export function isAsked({ path }: { path: Path }, campaignId: string): boolean {
  if (isLive(campaignId)) return false
  const [field, , part] = path
  return path.length === 1
    ? field === 'name' || field === 'fear'
    : field === 'countdowns' && path.length === 3 && part === 'value'
}

export function askWords({ unitId, path, mine, theirs }: Ask): SaveAskWords {
  const c = allCampaigns().find(x => x.id === unitId)
  const countdown = path[0] === 'countdowns' && c?.countdowns.find(x => x.id === path[1])
  const what =
    path[0] === 'name'
      ? 'The name'
      : path[0] === 'fear'
        ? 'Fear'
        : (countdown && countdown.name.trim()) || 'A countdown'
  const say = (value: unknown) => String(value ?? '') || 'none'
  return {
    heading: `${what} changed in two places`,
    message: `${c?.name.trim() || 'This campaign'} was changed here and somewhere else. Which should it keep?`,
    mine: say(mine),
    theirs: say(theirs)
  }
}
