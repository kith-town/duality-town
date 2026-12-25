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
          text: 'Press the search button in the header, or **Ctrl K** (**⌘ K** on a Mac). Everyday words work, not just the rulebook’s names.'
        },
        {
          title: 'Or browse a list.',
          text: 'Every class, card, weapon and adversary is on the [Reference](/) page. Filters narrow a long list.'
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
      summary: 'Step by step, or a finished one in a minute.',
      group: 'playing',
      lede: 'Start in the Builder. You can stop at any step and pick it up later.',
      steps: [
        {
          title: 'Choose how to start.',
          text: '“New character” goes one choice at a time. “Quick start” rolls a finished character, or gives you a ready-made one.'
        },
        {
          title: 'Make your choices.',
          text: 'Each step shows the rules for what you’re picking. The sheet adds up the numbers for you.'
        },
        {
          title: 'Open the sheet.',
          text: 'Everything you chose is on it, ready to play. Press Edit to change any of it later.'
        }
      ],
      notes: [
        '**Already have one elsewhere?** The Builder can import a character from Demiplane, or from a file you exported here.'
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
        '**What others see:** your GM and the party can open your sheet, but not your notes, and can’t change it. Your GM can suggest a change, and you decide.'
      ],
      action: { label: 'Open your campaigns', href: '/campaigns/' }
    },
    {
      slug: 'play-from-your-sheet',
      title: 'Play from your sheet',
      summary: 'Roll, mark, rest and level up without leaving it.',
      group: 'playing',
      lede: 'Your sheet rolls the dice and keeps the marks. What you mark is on the dark half, the same on every tab. What you do is on the other half, in tabs: Play, Features, Gear, Story and Log.',
      steps: [
        {
          title: 'Press Roll.',
          text: 'Say what you’re rolling, make your choices for it, and see the result. Attack beside a weapon, and Cast or Use on a card, take you straight there.'
        },
        {
          title: 'Press a box to mark it.',
          text: 'Hit Points, Stress, Armor Slots and Hope all work this way. Pressed the wrong one? Undo goes back ten steps.'
        },
        {
          title: 'Use the buttons for the big moments.',
          text: 'Rest and Level up walk you through the choices, and mark what changes.'
        }
      ],
      notes: [
        '**What a card costs:** each card in your loadout shows the Hope or Stress it takes to use, and says when you’re short.',
        '**In a campaign?** Your sheet gets a Party tab, with everybody else’s characters.',
        '**On Discord?** The [Discord bot](/bot/) can roll from the same sheet.',
        '**A dotted line under a word or a number?** Point at it or press it: it explains itself, down to the SRD page.',
        '**Prefer paper?** “Share” prints the sheet, or its cards.'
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
          text: 'Signed out, the button asks you to sign in first. You need a free account, linked to Kith.town, where campaigns are kept: the page asks you once. Then give it a name. The party’s level comes from its characters, or you can set it on the Party tab until there are some.'
        },
        {
          title: 'Invite your players.',
          text: 'Press “Invite players” on the Overview tab, and send them the link. Later, the Party tab has it. Each player needs a free account to join, and brings a character.'
        },
        {
          title: 'Pick any optional rules.',
          text: 'They’re on the Prep tab. Your players see the ones you turn on, and some add their own boxes to the sheets too.'
        }
      ],
      notes: [
        '**Each time you play,** press “Start session”, which is there once a player has joined. It asks first, since it can’t be undone: every player gets their once-a-session uses back, the roll list is cleared, and today goes in your session log.',
        '**Playing in person?** You can also add characters by name and level, so your players need no accounts.'
      ],
      action: { label: 'Go to Campaigns', href: '/campaigns/' }
    },
    {
      slug: 'run-a-fight',
      title: 'Build an encounter',
      summary: 'Spend Battle Points on adversaries.',
      group: 'running',
      lede: 'Build an encounter ahead of time, with its adversaries’ stat blocks to hand.',
      steps: [
        {
          title: 'Press “New encounter” on the campaign’s Overview tab, or “Build” for the first.',
          text: 'It works out your Battle Points from the size of the party.'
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
        '**At the table:** a name in the encounter goes to its stat block, and Fear and countdowns are on the campaign’s page. Keep the adversaries’ Hit Points and Stress yourself, since the site doesn’t count them.',
        '**How Battle Points work** is in the rules: [Adversaries and Environments](/rules/adversaries-and-environments/).'
      ],
      action: { label: 'Go to Campaigns', href: '/campaigns/' }
    },
    {
      slug: 'what-your-players-see',
      title: 'What your players see',
      summary: 'What shows on their screens, and what stays yours.',
      group: 'running',
      lede: 'Players who joined with your invite see some of the campaign change as you change it.',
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
      notes: ['**Careful with countdown names.** “The duke betrays them” would give it away.'],
      action: { label: 'Go to Campaigns', href: '/campaigns/' }
    },
    {
      slug: 'where-your-work-is-kept',
      title: 'Where your work is kept',
      summary: 'In this browser, or on every device you sign in on.',
      group: 'everyone',
      lede: 'A new character is saved as soon as you choose something for them. Signed out, your characters are saved in this browser only. Signed in, they’re saved to your account too. Campaigns need an account.',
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
        '**Take the time you need.** The game starts again when you’re ready.',
        '**Before you play,** the campaign’s Safety tab has its lines and veils, for what stays out of the game or out of view. Anybody in the campaign can add one, and nobody is told who did.',
        'Based on the [X-Card](https://tinyurl.com/x-card-rpg) by John Stavropoulos.'
      ]
    }
  ]
}
