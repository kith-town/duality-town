import type { ChangelogEntry } from 'kithtown/astro/changelog'
import { curly } from './curly'

/**
 * /whats-new/ is read from pull request titles, and players read it. Titles written before
 * that was the rule are put in their words here, by pull request; `null` leaves out what no
 * player can notice, and what a later change took back. New ones need no line here: write the
 * title for the player.
 */
const SAYS: Record<number, string | null> = {
  296: 'Campaigns link to each character’s own sheet',
  294: 'Dice take a moment to roll before the result shows',
  279: null,
  281: null,
  250: null,
  228: 'Your last ten overwritten versions of a character or campaign are kept safe',
  226: null,
  224: 'Set a bonus on your sheet by hand',
  222: 'Add your own homebrew weapons and armor',
  221: 'A campaign you delete here is removed on Kith.town too, and one switched off there is hidden here',
  220: 'Carried weapons, a description for your character, and questions to help with your story',
  219: 'The site tells you when a sign-in did not finish',
  218: 'Martial stances and Focus, and your companion’s training when you level up',
  217: 'Pages no longer wait in silence while they check who is signed in',
  216: 'Rows and columns hold still while a page loads and while you use it',
  215: 'Class dice and tokens on the sheet and in the dice tray',
  214: null,
  213: 'A stop sign on every open screen of a campaign',
  212: 'Delete and Leave ask first, so a double press can’t erase anything',
  211: null,
  210: 'Death moves, a card’s own dice, potions and vault swaps on the sheet',
  209: 'Named tabs and clearer invites',
  208: 'The bot can join your server',
  207: 'Show your rolls to the party, and see the GM’s suggestions on your sheet',
  206: 'Changes made on two devices, or by two people at once, are all kept',
  205: 'The printed sheet shows every card in full, with no blank pages',
  204: null,
  203: 'Weapons stay in view beside the side panel on phones and tablets',
  202: 'Correct weapon damage, paid rolls and what a rest clears',
  201: 'Deleting your account removes this browser’s copy and your Kith.town characters',
  200: 'Light or dark follows your device until you pick one',
  195: 'Signing out removes this browser’s copy of your characters, and warns you first',
  193: null,
  191: null,
  190: null,
  188: null,
  187: null,
  181: 'A player’s campaign page is a full page, with the footer under it',
  172: null,
  171: null,
  169: null,
  165: null,
  160: null,
  158: null,
  157: null,
  154: null,
  153: null,
  152: null,
  151: null,
  150: null,
  149: null,
  148: null,
  122: null,
  118: null,
  112: null,
  111: null,
  110: null,
  106: null,
  103: null,
  102: null,
  93: null,
  85: null,
  83: null,
  75: null,
  63: 'A full card for every SRD entry',
  52: null,
  50: null,
  37: null,
  26: 'Filters for the reference lists',
  18: null
}

/** One day of the page: what is new, then what was put right. */
export type Day = { date: string; added: string[]; fixed: string[] }

/** One kind's titles in the reader's words, without their numbers; what says nothing to them left out. */
const inWords = (items: readonly string[]): string[] =>
  items.flatMap(item => {
    const link = / \(\[#(\d+)\]\([^)]+\)\)$/.exec(item)
    const title = link ? item.slice(0, link.index) : item
    const says = link ? SAYS[Number(link[1])] : undefined
    return says === null ? [] : [says ?? curly(title.charAt(0).toUpperCase() + title.slice(1))]
  })

/** The changelog by the day, newest first, from its new things and its fixes read apart. */
export function newAndFixed(
  added: readonly ChangelogEntry[],
  fixed: readonly ChangelogEntry[]
): Day[] {
  const on = (list: readonly ChangelogEntry[], date: string) =>
    inWords(list.find(day => day.date === date)?.items ?? [])
  return [...new Set([...added, ...fixed].map(day => day.date))]
    .sort((a, b) => b.localeCompare(a))
    .map(date => ({ date, added: on(added, date), fixed: on(fixed, date) }))
    .filter(day => day.added.length + day.fixed.length > 0)
}
