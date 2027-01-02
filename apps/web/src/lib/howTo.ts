/**
 * How to use Duality.town (`/how-to-use/`): short pages on what no single screen can say, on the
 * kit's `HowTo`. Never the game's rules, which these pages link to. A page that has to explain one
 * confusing button is a sign to fix the button, and a change to one of these flows changes its
 * page in the same pull request.
 */
import type { HowTo } from 'kithtown/core/how-to'
import { stopSignTopic } from 'kithtown/core/how-to'
import { kithTopic } from 'kithtown/kith/core'

export const HOW_TO: HowTo = {
  href: '/how-to-use/',
  groups: {
    playing: 'If you’re playing',
    running: 'If you’re the GM',
    everyone: 'For everyone'
  },
  topics: [
    {
      slug: 'look-up-a-rule',
      title: 'Look up a rule',
      summary: 'Search from any page, or filter a list.',
      group: 'playing',
      lede: 'You don’t need an account to read anything here.',
      steps: [
        {
          title: 'Search from any page.',
          text: 'Press the search button in the header, or **Ctrl K** (**⌘ K** on a Mac). '
        },
        {
          title: 'Or browse a list.',
          text: 'Everything is on the [Reference](/) page. Lists have filters.'
        },
        {
          title: 'Share what you found.',
          text: 'Each entry has its own page. Paste its address in Discord and it shows as a card.'
        }
      ],
      action: { label: 'Open the reference', href: '/' }
    },
    {
      slug: 'make-a-character',
      title: 'Make a character',
      summary: 'Build one, or use Quick start.',
      group: 'playing',
      lede: 'Start in the Builder. You can stop at any step and come back.',
      steps: [
        {
          title: 'Choose how to start.',
          text: '“New character” goes step by step. “Quick start” rolls a character, or gives you a ready-made one.'
        },
        {
          title: 'Make your choices.',
          text: 'Each step shows the rules for it. The sheet does the math.'
        },
        {
          title: 'Open the sheet.',
          text: 'Press Edit to change anything.'
        }
      ],

      action: { label: 'Go to the Builder', href: '/build/' }
    },
    {
      slug: 'join-a-campaign',
      title: 'Join a campaign',
      summary: 'What your GM’s link does.',
      group: 'playing',
      lede: 'Your GM sends you a link. Open it, sign in, and join.',
      steps: [
        { title: 'Open the link.', text: 'It names the campaign and its GM before you join.' },
        {
          title: 'Sign in and press “Join campaign”.',
          text: 'With Discord, Google or an email address.'
        },
        {
          title: 'Bring a character.',
          text: 'Pick one of yours on the campaign’s Overview tab, or make a new one from there. It stays yours, and you can swap it later.'
        }
      ],
      notes: [
        '**What others see:** your GM and the party can open your sheet, but not your notes. Your GM can edit it too, and your Log lists each GM edit. While you’re out of a session, they can also roll and rest for you.'
      ],
      action: { label: 'Open your campaigns', href: '/campaigns/' }
    },
    {
      slug: 'play-from-your-sheet',
      title: 'Play from your sheet',
      summary: 'Roll, mark, rest and level up.',
      group: 'playing',
      lede: 'What changes in play is on the left. On a phone, it’s at the top.',
      steps: [
        {
          title: 'Press Roll.',
          text: 'Pick what you’re rolling. You can also press Attack on a weapon, or Cast or Use on a card.'
        },
        {
          title: 'Press a box to mark it.',
          text: 'This works for Hit Points, Stress, Armor Slots and Hope. Undo goes back ten steps.'
        },
        {
          title: 'Press Rest or Level up.',
          text: 'Each one goes through its choices and marks the changes.'
        }
      ],
      notes: [
        '**Card costs:** each card in your loadout shows the Hope or Stress it costs.',

        '**Dotted underline:** hover or press it to see the rule and its SRD page.',
        '**To print:** press “Print”.'
      ],
      action: { label: 'Open your characters', href: '/build/' }
    },
    {
      slug: 'start-a-campaign',
      title: 'Start a campaign',
      summary: 'Name it, invite your players, pick optional rules.',
      group: 'running',
      lede: 'A campaign keeps your party, Fear, countdowns, encounters and notes on one page.',
      steps: [
        {
          title: 'Press “New campaign”.',
          text: 'You need a free account, linked to Kith.town. Give the campaign a name. The party’s level comes from its characters, or you can set it on the Party tab.'
        },
        {
          title: 'Invite your players.',
          text: 'Press “Invite players” on the Overview tab and send them the link. Each player needs a free account.'
        },
        {
          title: 'Pick any optional rules.',
          text: 'They’re on the Prep tab. Your players see the ones you turn on. Some add boxes to the sheets.'
        }
      ],
      notes: [
        '**Each time you play,** press “Start session”. It resets once-per-session uses and adds today to your session log. It cannot be undone. A player has to join first.',
        '**When the party levels up,** press “Level up the party” on the Party tab. Each player’s sheet takes them through it, and you see who’s done.',
        '**When a player is out,** open their sheet from the Party tab and press “GM edit” to roll and rest for them. Kith.town knows who said Out. If your campaign isn’t on Kith.town, press “Out today” on their sheet first.',
        '**Playing in person?** You can also add characters by name and level, so your players need no accounts.'
      ],
      action: { label: 'Go to Campaigns', href: '/campaigns/' }
    },
    {
      slug: 'run-a-fight',
      title: 'Build an encounter',
      summary: 'Spend Battle Points on adversaries.',
      group: 'running',
      lede: 'An encounter shows the stat block of every adversary in it.',
      steps: [
        {
          title: 'Press “New encounter” on the campaign’s Overview tab, or “Build” for the first.',
          text: 'Battle Points come from the size of the party.'
        },
        {
          title: 'Add adversaries.',
          text: 'On the Add adversaries tab. The number at the top says how many points are left. You can write your own adversary too.'
        },
        {
          title: 'Set the scene.',
          text: 'The fight tab has every stat block. There, pick an environment and how much Fear to spend, and write down what the adversaries want.'
        }
      ],
      notes: [
        'The site doesn’t track adversaries’ Hit Points and Stress. Fear and countdowns are on the campaign’s page.',
        '**How Battle Points work** is in the rules: [Adversaries and Environments](/rules/adversaries-and-environments/).'
      ],
      action: { label: 'Go to Campaigns', href: '/campaigns/' }
    },
    {
      slug: 'what-your-players-see',
      title: 'What your players see',
      summary: 'What players see, and what only you see.',
      group: 'running',
      lede: 'Players in the campaign see some of your changes as you make them.',
      lists: [
        {
          heading: 'They see',
          items: [
            'Fear, and every countdown by name',
            'The party, and each other’s sheets',
            'The party’s rolls',
            'The optional rules you turned on',
            'The Wiki tab, which everybody writes: only you see your notes and hidden pages',
            'Lines and veils, and your code of conduct, on the Safety tab'
          ]
        },
        {
          heading: 'Only you see',
          items: [
            'Encounters and adversaries',
            'NPCs, your notes and your session log',
            'Who pressed the X-Card, if you ask'
          ]
        }
      ],
      notes: ['Players can read countdown names.'],
      action: { label: 'Go to Campaigns', href: '/campaigns/' }
    },
    {
      slug: 'where-your-work-is-kept',
      title: 'Where your work is kept',
      summary: 'In this browser, or on every device you sign in on.',
      group: 'everyone',
      lede: 'Signed out, characters are saved in this browser only. Signed in, they are saved to your account. Campaigns need an account.',
      steps: [
        {
          title: 'To move to another device, sign in on both.',
          text: 'What you made before signing in is added to your account.'
        },
        {
          title: 'No account? Use a file.',
          text: 'Press “Export all” on one device, then import the file on the other. That moves characters. Campaigns have a file of their own, and bringing one in needs an account.'
        }
      ],
      notes: [
        '**What a file leaves out:** pictures you added while signed out, and which character belongs to which campaign. Add those again.',
        '**Deleted a character by mistake?** Press Undo within ten seconds. After that they’re gone, on every device.',
        '**Signing out** clears your saved copies from that browser. They stay in your account.',
        '**Sharing a sheet:** once it’s in your account, anyone with its link can read it but not change it. Under “Share” you can make it private, so only your GM and party can.'
      ],
      action: { label: 'Open your account', href: '/account/' }
    },
    kithTopic({
      site: 'Duality.town',
      keeps: [
        'Your characters and their sheets',
        'The campaign’s invite link, and removing a player',
        'Fear, countdowns, encounters and notes',
        'The rules reference'
      ],
      action: { label: 'Open your campaigns', href: '/campaigns/' }
    }),
    {
      ...stopSignTopic({
        gm: 'GM',
        sign: 'X-Card',
        where:
          'the red button at the lower left of every page of your campaign, and of your sheet in one',
        told: 'Every open page of the campaign says so, and so does its Discord channel if it has one.',
        action: { label: 'Open your campaigns', href: '/campaigns/' }
      }),
      slug: 'the-x-card',
      notes: [
        '**No button yet?** It appears once your campaign has its invite link. If you play without accounts, agree on a word or a card at the table instead.',
        '**In Discord?** Type **/duality x-card** and only you see the answer. Kith.town’s bot has it too, as **/x-card**, for anybody with the campaign’s Discord role.',
        '**No Discord?** Somebody who doesn’t have the campaign open won’t see it, so say out loud that you’re stopping.',

        'Lines and veils are on the campaign’s Safety tab. Anybody in the campaign can add one. Nobody is told who did.',
        'Based on the [X-Card](https://tinyurl.com/x-card-rpg) by John Stavropoulos.'
      ]
    }
  ]
}
