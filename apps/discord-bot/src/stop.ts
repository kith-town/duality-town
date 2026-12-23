/**
 * The X Card from Discord: `/duality x-card` pauses the game, as the red button
 * on the site does, and the site runs it (`apps/web/src/server/stopByBot.ts`).
 * The answer is only for whoever pressed it, and nothing here says who that was.
 * Typing the command is the asking once the button does, so it goes up at once,
 * with a button to take it down.
 */
import {
  type APIApplicationCommandSubcommandOption,
  type APIInteraction,
  ApplicationCommandOptionType
} from 'discord-api-types/v10'
import { reportError } from 'kithtown/worker/errors'
import { type Account, accountOf } from './account'
import { ACCENT, asWritten, type Button, type Card, title } from './components'
import { encode } from './customId'
import { type Refusal, refuse } from './play'
import type { BotStore, StopPerson, StopTable, StopUp } from './store'

const TELL = 'Please tell the table yourself, out loud or here.'
/** Kith.town's bot takes the campaign's Discord role; this one knows accounts here alone. */
const KITH_TOO =
  'If your campaign is on Kith.town and you have its Discord role, `/x-card` from Kith.town’s bot works too.'

/** Buttons a card's row holds, and the rows a pick may take: twenty-five campaigns. */
const ROW = 5
const MOST = 25

/** `/duality x-card`, as Discord is told of it. */
export const X_CARD: APIApplicationCommandSubcommandOption = {
  type: ApplicationCommandOptionType.Subcommand,
  name: 'x-card',
  description: 'Pause the game, no reason needed. Only your GM learns it was you',
  options: [
    {
      type: ApplicationCommandOptionType.String,
      name: 'campaign',
      description: 'Which one (default: this channel’s, or your only one)',
      autocomplete: true
    }
  ]
}

/** The channel it was typed in and, in a thread, the one the thread hangs off. */
export const channelsOf = (i: APIInteraction): string[] =>
  [
    i.channel?.id ?? i.channel_id,
    i.channel && 'parent_id' in i.channel ? i.channel.parent_id : null
  ].filter((id): id is string => typeof id === 'string' && id !== '')

const personOf = (account: Account, discordId: string): StopPerson => ({
  ...account,
  discordId
})

/** They have no account here, so there is no seat to press it from. */
const NO_ACCOUNT = refuse(
  'The X Card isn’t up',
  `This Discord account isn’t signed in on Duality.town, so the bot can’t tell which campaign you’re in. ${TELL} ${KITH_TOO}`
)

/** The answer didn't come in time for Discord, or at all: it may be up. */
const NOT_SURE = refuse('The X Card may not be up', `Duality.town didn’t answer in time. ${TELL}`)

/** The same, of taking it down. */
const NOT_SURE_DOWN = refuse(
  'The X Card may still be up',
  'Duality.town didn’t answer in time. Look at your campaign’s page before you play on.'
)

async function pressCard(
  store: BotStore,
  who: StopPerson,
  where: { table: string | null; channelIds: string[] },
  since: number
): Promise<Card | Refusal> {
  const within = Math.max(0, ANSWER_MS - BACK_MS - (Date.now() - since))
  const answer = await store.pressStop(who, { ...where, within })
  if ('up' in answer) return upCard(answer.up)
  if ('pick' in answer) return pickCard(answer.pick)
  switch (answer.no) {
    case 'none':
      return refuse(
        'The X Card isn’t up',
        `You aren’t in a campaign on Duality.town that has its invite link yet. ${TELL} ${KITH_TOO}`
      )
    case 'not-yours':
      return refuse(
        'The X Card isn’t up',
        `That isn’t one of your campaigns. Pick one from the list as you type. ${TELL}`
      )
    case 'failed':
      return refuse('The X Card didn’t go through', TELL)
  }
}

/** Where it got to: only what is known to have happened. */
function reached({ at, posted, unconfirmed, trying, sending }: StopUp): string {
  const screens =
    at === null ? 'The site couldn’t show it.' : 'Every open page of the campaign shows it.'
  if (posted) return `${screens} Its Discord channel has the alert.`
  if (unconfirmed) return `${screens} Discord hasn’t confirmed the alert. ${TELL}`
  if (sending) return `${screens} The alert is still on its way to Discord. ${TELL}`
  if (trying)
    return `${screens} The alert hasn’t reached Discord yet, and Kith.town keeps trying. ${TELL}`
  return `${screens} The alert didn’t reach Discord. ${TELL}`
}

function upCard(up: StopUp): Card {
  const who = up.runs
    ? 'It doesn’t say who pressed it. If your campaign has another GM on Kith.town, only they are told.'
    : 'Only your GM is told it was you, and nobody will ask you why.'
  // On no screen and not known to be in Discord, nobody may have seen it.
  const heading =
    up.at === null && !up.posted
      ? title(`The X Card may not be up for ${asWritten(up.name)}`, [])
      : title(`The X Card is up for ${asWritten(up.name)}`, ['The game is paused'])
  return {
    accent: ACCENT.error,
    blocks: [
      {
        kind: 'text',
        content: `${heading}\n${who}\n${reached(up)}`
      },
      ...(up.at === null
        ? []
        : [
            {
              kind: 'buttons' as const,
              buttons: [
                {
                  label: 'Resume play',
                  customId: encode({ action: 'xlift', table: up.id, at: up.at })
                }
              ]
            }
          ])
    ]
  }
}

/** Nothing is up yet: one press more says which game. */
function pickCard(tables: StopTable[]): Card {
  const buttons: Button[] = tables.slice(0, MOST).map(({ id, name }) => ({
    label: name,
    customId: encode({ action: 'xpress', table: id })
  }))
  return {
    accent: ACCENT.error,
    blocks: [
      {
        kind: 'text',
        content: title('Which game do you want to pause?', ['The X Card isn’t up yet'])
      },
      ...Array.from({ length: Math.ceil(buttons.length / ROW) }, (_, n) => ({
        kind: 'buttons' as const,
        buttons: buttons.slice(n * ROW, (n + 1) * ROW)
      }))
    ]
  }
}

async function liftCard(
  store: BotStore,
  who: StopPerson,
  table: string,
  at: number
): Promise<Card | Refusal> {
  if (!(await store.liftStop(who, table, at)))
    return refuse(
      'Your GM takes it down now',
      'Somebody else has pressed the X Card too, or it isn’t yours to take down.'
    )
  return {
    accent: ACCENT.gold,
    blocks: [
      {
        kind: 'text',
        content: `${title('That pause is over', ['Play on when you’re ready'])}\nIf the X Card has gone up again since, that one is still up.`
      }
    ]
  }
}

/** How long an answer may take: Discord gives three seconds, and the press goes on without it. */
const ANSWER_MS = 2300
/** What the site leaves of that for its answer to come back. */
const BACK_MS = 300

/** The command, or a button under its answer: to press it, or to take down the pause of `liftAt`. */
export async function xCard(
  {
    store,
    waitUntil
  }: { store: BotStore | null; waitUntil?: ((work: Promise<unknown>) => void) | undefined },
  discordId: string,
  act: { table: string | null; channelIds: string[] } | { table: string; liftAt: number }
): Promise<Card | Refusal> {
  const unsure = 'liftAt' in act ? NOT_SURE_DOWN : NOT_SURE
  if (!store) return unsure
  const since = Date.now()
  const answering = (async () => {
    const account = await accountOf(store, discordId)
    if (!account) return NO_ACCOUNT
    const who = personOf(account, discordId)
    return 'liftAt' in act
      ? liftCard(store, who, act.table, act.liftAt)
      : pressCard(store, who, act, since)
  })().catch((error: unknown) => {
    reportError(error, { evt: 'error', name: 'x-card' })
    return unsure
  })
  waitUntil?.(answering)
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<Refusal>(resolve => {
    timer = setTimeout(() => resolve(unsure), ANSWER_MS)
  })
  return Promise.race([answering, late]).finally(() => clearTimeout(timer))
}
