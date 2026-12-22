import type { ChangelogEntry } from 'kithtown/astro/changelog'

/**
 * /whats-new/ is read from pull request titles, and players read it. Titles written before
 * that was the rule are put in their words here, by pull request; `null` leaves out what no
 * player can notice. New ones need no line here: write the title for the player.
 */
const SAYS: Record<number, string | null> = {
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
  208: 'The bot can join your server, and the Activity opens a channel’s campaign',
  207: 'Show your rolls to the party, and see the GM’s suggestions on your sheet',
  206: 'Changes made on two devices, or by two people at once, are all kept',
  205: 'The printed sheet shows every card in full, with no blank pages',
  204: 'Run a fight with every mark kept, dice for the GM, and what each adversary deals now',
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
  181: 'A player’s campaign page is a full page, with the footer under it'
}

/** The changelog in the reader's words, with the days that say nothing to them left out. */
export function forPlayers(days: readonly ChangelogEntry[]): ChangelogEntry[] {
  return days.flatMap(day => {
    const items = day.items.flatMap(item => {
      const link = / \(\[#(\d+)\]\([^)]+\)\)$/.exec(item)
      const says = link ? SAYS[Number(link[1])] : undefined
      if (says === null) return []
      return says && link ? `${says}${link[0]}` : item.charAt(0).toUpperCase() + item.slice(1)
    })
    return items.length ? [{ ...day, items }] : []
  })
}
