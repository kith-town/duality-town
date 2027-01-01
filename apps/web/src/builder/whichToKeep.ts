/** The values of a character worth a question when two devices changed one, and how it is put. */
import type { Path } from 'kithtown/saving'
import type { Ask } from 'kithtown/saving/browser'
import type { SaveAskWords } from 'kithtown/ui/save-ask'
import { callName } from './callName'
import { allCharacters } from './store'

const ASKED: Record<string, { what: string; unit?: string }> = {
  name: { what: 'The name' },
  'play.hp': { what: 'Hit Points', unit: 'marked' },
  'play.stress': { what: 'Stress', unit: 'marked' },
  'play.armor': { what: 'Armor Slots', unit: 'marked' },
  'play.hope': { what: 'Hope' },
  'play.gold.handfuls': { what: 'Gold', unit: 'handfuls' },
  'play.gold.bags': { what: 'Gold', unit: 'bags' },
  'play.gold.chest': { what: 'Gold', unit: 'chests' }
}

/** For the rest the later edit wins. */
export const isAsked = ({ path }: { path: Path }): boolean => path.join('.') in ASKED

export function askWords({ unitId, path, mine, theirs }: Ask): SaveAskWords {
  const { what, unit } = ASKED[path.join('.')] ?? { what: 'Something' }
  const c = allCharacters().find(x => x.id === unitId)
  const say = (value: unknown) => [String(value ?? '') || 'none', ...(unit ? [unit] : [])].join(' ')
  return {
    heading: `${what} changed in two places`,
    message: `${c ? callName(c) : 'This character'} was changed here and somewhere else. Which should it keep?`,
    mine: say(mine),
    theirs: say(theirs)
  }
}
