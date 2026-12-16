/**
 * The bot's commands: one `/duality` command whose subcommands do everything
 * (as salvageunion.io's `/su`, so ours never competes with every other dice
 * bot's `/roll`), plus the message menu "Look up in the SRD".
 *
 * `COMMANDS` is what `register.ts` sends Discord and what the site's /bot/ page
 * lists (gen-command-list.ts). Each handler answers in the HTTP response, so the
 * bot needs no token at runtime.
 */
import {
  type APIApplicationCommandBasicOption,
  type APIApplicationCommandInteractionDataBasicOption,
  type APIApplicationCommandInteractionDataOption,
  type APIApplicationCommandOptionChoice,
  type APIInteraction,
  type APIInteractionResponse,
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ApplicationIntegrationType,
  InteractionContextType,
  InteractionResponseType,
  InteractionType,
  type RESTPutAPIApplicationCommandsJSONBody,
} from 'discord-api-types/v10'
import {
  accountOf,
  campaignCard,
  campaignsOf,
  characterCard,
  charactersOf,
  meCard,
  noAccountCard,
} from './account'
import { ACCENT, type Button, type Card, message, notice, signed, title } from './components'
import { decode, encode } from './customId'
import { type DiceResult, diceCard, rollDice } from './dice'
import {
  type Advantage,
  type DualityRequest,
  type DualityResult,
  dualityCard,
  rollDuality,
} from './duality'
import {
  FEEDBACK_MAX,
  FEEDBACK_MIN,
  FEEDBACK_REFUSAL,
  FEEDBACK_THANKS,
  feedbackKind,
} from './feedback'
import { lootCard, rollLoot } from './loot'
import {
  bind,
  characterOf,
  experiencesOf,
  isRefusal,
  MOVE_IDS,
  mark,
  type Refusal,
  rest,
  type SheetRoll,
  sheetRoll,
  type TrackName,
  takeDamage,
  unbind,
} from './play'
import {
  choiceOf,
  entryCard,
  keyOf,
  LOOT_TABLES,
  type LootTable,
  metaOf,
  RARITY_DICE,
  resolve,
  search,
  urlOf,
} from './reference'
import type { BotStore } from './store'
import { findTerms, MAX_TERMS } from './terms'

export const COMMAND = 'duality'
export const MESSAGE_MENU = 'Look up in the SRD'

const S = ApplicationCommandOptionType
/** Installable on a server and by a person (for DMs and servers without the bot). */
const REACH = {
  integration_types: [
    ApplicationIntegrationType.GuildInstall,
    ApplicationIntegrationType.UserInstall,
  ],
  contexts: [
    InteractionContextType.Guild,
    InteractionContextType.BotDM,
    InteractionContextType.PrivateChannel,
  ],
}

/** The character a sheet command plays; without it, the one saved most recently. */
const characterOption = {
  type: S.String,
  name: 'character',
  description: 'Which of your characters (default: the one you saved last)',
  autocomplete: true,
} as const

const TRAIT_CHOICES = [
  ...['agility', 'strength', 'finesse', 'instinct', 'presence', 'knowledge'].map((t) => ({
    name: t.charAt(0).toUpperCase() + t.slice(1),
    value: t,
  })),
  { name: 'Spellcast', value: 'spellcast' },
]

const withOption: APIApplicationCommandBasicOption = {
  type: S.String,
  name: 'with',
  description: 'Advantage adds a d6, disadvantage subtracts one',
  choices: [
    { name: 'Advantage', value: 'advantage' },
    { name: 'Disadvantage', value: 'disadvantage' },
  ],
}

const difficultyOption = {
  type: S.Integer,
  name: 'difficulty',
  description: 'Say whether it succeeds',
  min_value: 1,
  max_value: 40,
} as const

const experienceOption = {
  type: S.String,
  name: 'experience',
  description: 'Spend a Hope to add an Experience',
  autocomplete: true,
} as const

const MOVE_CHOICES = MOVE_IDS.map((id) => ({
  name: {
    wounds: 'Tend to Wounds',
    stress: 'Clear Stress',
    armor: 'Repair Armor',
    prepare: 'Prepare',
    project: 'Work on a Project (long rest)',
  }[id],
  value: id,
}))

const privateOption = {
  type: S.Boolean,
  name: 'private',
  description: 'Only you see it, with a button to post it to the channel',
} as const

export const COMMANDS: RESTPutAPIApplicationCommandsJSONBody = [
  {
    name: COMMAND,
    type: ApplicationCommandType.ChatInput,
    description: 'Daggerheart™ Compatible rolls and SRD lookups from Duality.town',
    ...REACH,
    options: [
      {
        type: S.Subcommand,
        name: 'roll',
        description: 'Roll the Duality Dice: a Hope d12 and a Fear d12',
        options: [
          {
            type: S.Integer,
            name: 'modifier',
            description: 'Trait, Experience and other bonuses',
            min_value: -20,
            max_value: 20,
          },
          {
            type: S.String,
            name: 'with',
            description: 'Advantage adds a d6, disadvantage subtracts one',
            choices: [
              { name: 'Advantage', value: 'advantage' },
              { name: 'Disadvantage', value: 'disadvantage' },
            ],
          },
          {
            type: S.Integer,
            name: 'difficulty',
            description: 'Say whether it succeeds',
            min_value: 1,
            max_value: 40,
          },
          privateOption,
        ],
      },
      {
        type: S.Subcommand,
        name: 'dice',
        description: 'Roll any dice: damage, a d20, a pool (2d8+3, 4d6)',
        options: [
          {
            type: S.String,
            name: 'notation',
            description: 'Dice notation, like 2d8+3',
            required: true,
            max_length: 40,
          },
          privateOption,
        ],
      },
      {
        type: S.Subcommand,
        name: 'loot',
        description: 'Roll on an SRD loot table',
        options: [
          {
            type: S.String,
            name: 'table',
            description: 'Items or consumables',
            required: true,
            choices: LOOT_TABLES.map(({ name, value }) => ({ name, value })),
          },
          {
            type: S.Integer,
            name: 'rarity',
            description: 'How many d12s to roll (default 1d12, Common)',
            choices: RARITY_DICE,
          },
          privateOption,
        ],
      },
      {
        type: S.Subcommand,
        name: 'lookup',
        description: 'Look up anything in the SRD: rules, classes, cards, adversaries, gear',
        options: [
          {
            type: S.String,
            name: 'entry',
            description: 'What to look up',
            required: true,
            autocomplete: true,
          },
        ],
      },
      {
        type: S.Subcommand,
        name: 'me',
        description: 'Your Duality.town account: characters and campaigns',
      },
      {
        type: S.Subcommand,
        name: 'sheet',
        description: 'One of your saved characters, at a glance',
        options: [
          {
            type: S.String,
            name: 'character',
            description: 'Which one',
            required: true,
            autocomplete: true,
          },
        ],
      },
      {
        type: S.Subcommand,
        name: 'campaign',
        description: 'One of your campaigns: party, Fear and countdowns',
        options: [
          {
            type: S.String,
            name: 'campaign',
            description: 'Which one',
            required: true,
            autocomplete: true,
          },
        ],
      },
      {
        type: S.Subcommand,
        name: 'trait',
        description: 'Roll a trait from your sheet; Hope and Stress are marked for you',
        options: [
          {
            type: S.String,
            name: 'trait',
            description: 'Which trait',
            required: true,
            choices: TRAIT_CHOICES,
          },
          characterOption,
          experienceOption,
          withOption,
          difficultyOption,
          {
            type: S.Boolean,
            name: 'reaction',
            description: 'A reaction roll: no Hope gained, no Fear for the GM',
          },
        ],
      },
      {
        type: S.Subcommand,
        name: 'attack',
        description: 'Attack with a weapon on your sheet, damage included',
        options: [
          {
            type: S.String,
            name: 'weapon',
            description: 'Which weapon',
            required: true,
            choices: [
              { name: 'Primary', value: 'primary' },
              { name: 'Secondary', value: 'secondary' },
              { name: 'Beastform', value: 'beastform' },
            ],
          },
          characterOption,
          experienceOption,
          withOption,
          difficultyOption,
          {
            type: S.String,
            name: 'trait',
            description: 'For a weapon that attacks with any trait',
            choices: TRAIT_CHOICES.slice(0, 6),
          },
        ],
      },
      {
        type: S.Subcommand,
        name: 'mark',
        description: 'Mark or clear Hit Points, Stress, Hope or Armor Slots on your sheet',
        options: [
          {
            type: S.String,
            name: 'what',
            description: 'Which track',
            required: true,
            choices: [
              { name: 'Hit Points', value: 'hp' },
              { name: 'Stress', value: 'stress' },
              { name: 'Hope', value: 'hope' },
              { name: 'Armor Slots', value: 'armor' },
            ],
          },
          {
            type: S.Integer,
            name: 'amount',
            description: 'How many to mark; negative clears',
            required: true,
            min_value: -12,
            max_value: 12,
          },
          characterOption,
        ],
      },
      {
        type: S.Subcommand,
        name: 'damage',
        description: 'Take damage: Hit Points are marked by your thresholds',
        options: [
          {
            type: S.Integer,
            name: 'amount',
            description: 'The damage rolled against you',
            required: true,
            min_value: 0,
            max_value: 200,
          },
          {
            type: S.Boolean,
            name: 'armor',
            description: 'Mark an Armor Slot to take it down one threshold',
          },
          characterOption,
        ],
      },
      {
        type: S.Subcommand,
        name: 'rest',
        description: 'Take a short or long rest with up to two downtime moves',
        options: [
          {
            type: S.String,
            name: 'kind',
            description: 'Short or long',
            required: true,
            choices: [
              { name: 'Short rest', value: 'short' },
              { name: 'Long rest', value: 'long' },
            ],
          },
          { type: S.String, name: 'first', description: 'A downtime move', choices: MOVE_CHOICES },
          {
            type: S.String,
            name: 'second',
            description: 'Another downtime move',
            choices: MOVE_CHOICES,
          },
          characterOption,
        ],
      },
      {
        type: S.Subcommand,
        name: 'bind',
        description: 'GM: bind this channel to your campaign, so rolls here give you Fear',
        options: [
          {
            type: S.String,
            name: 'campaign',
            description: 'Which of your campaigns',
            required: true,
            autocomplete: true,
          },
        ],
      },
      {
        type: S.Subcommand,
        name: 'unbind',
        description: 'Stop this channel feeding a campaign',
      },
      {
        type: S.Subcommand,
        name: 'feedback',
        description:
          'Suggest an idea or report a problem (filed as a public GitHub issue, unnamed)',
        options: [
          {
            type: S.String,
            name: 'kind',
            description: 'An idea, or something broken',
            required: true,
            choices: [
              { name: 'Suggestion', value: 'suggestion' },
              { name: 'Report', value: 'report' },
            ],
          },
          {
            type: S.String,
            name: 'note',
            description: 'What to suggest or what went wrong',
            required: true,
            min_length: FEEDBACK_MIN,
            max_length: FEEDBACK_MAX,
          },
        ],
      },
    ],
  },
  { name: MESSAGE_MENU, type: ApplicationCommandType.Message, ...REACH },
]

/** The subcommands that need a Duality.town account. */
export const NEEDS_ACCOUNT = new Set([
  'me',
  'sheet',
  'campaign',
  'trait',
  'attack',
  'mark',
  'damage',
  'rest',
  'bind',
  'unbind',
])

// ---- Reading an interaction ----------------------------------------------------------------

/** The site, which keeps every account, sheet, binding and note (store.ts); null when unbound. */
type Ctx = { store: BotStore | null }

const userOf = (i: APIInteraction) => i.member?.user ?? i.user
/** Where it was asked: the channel, its server, and what the asker may do there. */
const placeOf = (i: APIInteraction) => ({
  channelId: i.channel?.id ?? i.channel_id ?? null,
  guildId: i.guild_id ?? null,
  permissions: i.member?.permissions,
})
const whoOf = (i: APIInteraction) => {
  const u = userOf(i)
  return i.member?.nick ?? u?.global_name ?? u?.username ?? null
}

function subcommand(i: APIInteraction): {
  name: string
  options: Map<string, APIApplicationCommandInteractionDataBasicOption>
} | null {
  if (
    i.type !== InteractionType.ApplicationCommand &&
    i.type !== InteractionType.ApplicationCommandAutocomplete
  )
    return null
  const data = i.data as { options?: APIApplicationCommandInteractionDataOption[] }
  const sub = data.options?.[0]
  if (!sub || sub.type !== S.Subcommand) return null
  return {
    name: sub.name,
    options: new Map((sub.options ?? []).map((o) => [o.name, o])),
  }
}

const value = (o: APIApplicationCommandInteractionDataBasicOption | undefined) =>
  o && 'value' in o ? o.value : undefined
const optString = (m: Map<string, APIApplicationCommandInteractionDataBasicOption>, k: string) => {
  const v = value(m.get(k))
  return typeof v === 'string' ? v : null
}
const optNumber = (m: Map<string, APIApplicationCommandInteractionDataBasicOption>, k: string) => {
  const v = value(m.get(k))
  return typeof v === 'number' ? v : null
}
const optBool = (m: Map<string, APIApplicationCommandInteractionDataBasicOption>, k: string) =>
  value(m.get(k)) === true

const reply = (card: Card, ephemeral = false): APIInteractionResponse => ({
  type: InteractionResponseType.ChannelMessageWithSource,
  data: message(card, ephemeral),
})
const denial = (title: string, text: string): APIInteractionResponse => ({
  type: InteractionResponseType.ChannelMessageWithSource,
  data: notice(title, text),
})

// ---- Rolls -----------------------------------------------------------------------------------

export function dualityButtons(
  r: DualityResult,
  owner: string,
  isPrivate: boolean,
): Card['blocks'] {
  const buttons: Button[] = [
    {
      label: '↻ Roll again',
      customId: encode({ action: 'roll', owner, private: isPrivate, req: r }),
      primary: true,
    },
  ]
  if (isPrivate)
    buttons.push({ label: 'Post to channel', customId: encode({ action: 'post', result: r }) })
  return [{ kind: 'buttons', buttons }]
}

function dualityReply(req: DualityRequest, owner: string, who: string | null, isPrivate: boolean) {
  const r = rollDuality(req)
  return reply(dualityCard(r, who, dualityButtons(r, owner, isPrivate)), isPrivate)
}

function diceButtons(r: DiceResult, owner: string, isPrivate: boolean): Card['blocks'] {
  const buttons: Button[] = [
    {
      label: '↻ Roll again',
      customId: encode({ action: 'dice', owner, private: isPrivate, notation: r.notation }),
      primary: true,
    },
  ]
  if (isPrivate)
    buttons.push({
      label: 'Post to channel',
      customId: encode({ action: 'dpost', notation: r.notation, total: r.total, rolls: r.rolls }),
    })
  return [{ kind: 'buttons', buttons }]
}

function diceReply(notation: string, owner: string, who: string | null, isPrivate: boolean) {
  const r = rollDice(notation)
  if ('problem' in r) return denial('Can’t roll that', r.problem)
  return reply(diceCard(r, who, diceButtons(r, owner, isPrivate)), isPrivate)
}

function lootReply(
  table: LootTable,
  dice: number,
  owner: string,
  who: string | null,
  isPrivate: boolean,
) {
  const rolls = rollLoot(dice)
  const buttons: Button[] = [
    {
      label: '↻ Roll again',
      customId: encode({ action: 'loot', owner, private: isPrivate, table, dice }),
      primary: true,
    },
  ]
  if (isPrivate)
    buttons.push({ label: 'Post to channel', customId: encode({ action: 'lpost', table, rolls }) })
  return reply(lootCard(table, rolls, who, buttons), isPrivate)
}

const ADVANTAGE: Record<string, Advantage> = {
  advantage: 'advantage',
  disadvantage: 'disadvantage',
}

// ---- Commands --------------------------------------------------------------------------------

async function execute(i: APIInteraction, ctx: Ctx): Promise<APIInteractionResponse> {
  const data = i.data as {
    name?: string
    type?: number
    target_id?: string
    resolved?: {
      messages?: Record<
        string,
        { content?: string; author?: { username?: string; global_name?: string | null } }
      >
    }
  }
  if (data.name === MESSAGE_MENU) {
    const target = data.target_id ? data.resolved?.messages?.[data.target_id] : undefined
    return reply(
      termsCard(
        target?.content ?? '',
        target?.author?.global_name ?? target?.author?.username ?? null,
      ),
      true,
    )
  }
  const sub = subcommand(i)
  const owner = userOf(i)?.id
  if (!sub || !owner) return denial('Unknown command', 'Try `/duality lookup` or `/duality roll`.')
  const who = whoOf(i)
  const o = sub.options
  switch (sub.name) {
    case 'roll':
      return dualityReply(
        {
          modifier: optNumber(o, 'modifier') ?? 0,
          advantage: ADVANTAGE[optString(o, 'with') ?? ''] ?? null,
          difficulty: optNumber(o, 'difficulty'),
        },
        owner,
        who,
        optBool(o, 'private'),
      )
    case 'dice':
      return diceReply(
        (optString(o, 'notation') ?? '').replace(/\s+/g, ''),
        owner,
        who,
        optBool(o, 'private'),
      )
    case 'loot': {
      const table = LOOT_TABLES.find((t) => t.value === optString(o, 'table'))?.value ?? 'items'
      const dice = Math.min(5, Math.max(1, optNumber(o, 'rarity') ?? 1))
      return lootReply(table, dice, owner, who, optBool(o, 'private'))
    }
    case 'lookup': {
      const input = optString(o, 'entry') ?? ''
      const entry = resolve(input)
      const card = entry && entryCard(entry)
      if (!card)
        return denial(
          'Nothing found',
          `Nothing in the SRD is called “${input.slice(0, 80)}”. Pick from the list as you type.`,
        )
      return reply(card)
    }
    case 'me':
    case 'sheet':
    case 'campaign':
      return accountReply(
        sub.name,
        optString(o, 'character') ?? optString(o, 'campaign') ?? '',
        owner,
        ctx,
      )
    case 'trait':
    case 'attack':
    case 'mark':
    case 'damage':
    case 'rest':
    case 'bind':
    case 'unbind':
      return playReply(sub.name, o, i, owner, who, ctx)
    case 'feedback':
      return feedbackReply(optString(o, 'kind'), optString(o, 'note') ?? '', owner, ctx)
    default:
      return denial('Unknown command', 'Try `/duality lookup` or `/duality roll`.')
  }
}

/** `/duality feedback`: the site holds the note for the hourly sweep. Only the sender sees the answer. */
async function feedbackReply(
  kind: string | null,
  text: string,
  discordId: string,
  ctx: Ctx,
): Promise<APIInteractionResponse> {
  if (!ctx.store) return denial('Not available', 'Feedback can’t be sent from here right now.')
  const refusal = await ctx.store.feedback({ sender: discordId, kind: feedbackKind(kind), text })
  if (refusal !== null) return denial('Not sent', FEEDBACK_REFUSAL[refusal])
  return reply({ accent: ACCENT.gold, blocks: [{ kind: 'text', content: FEEDBACK_THANKS }] }, true)
}

async function accountReply(
  name: string,
  id: string,
  discordId: string,
  ctx: Ctx,
): Promise<APIInteractionResponse> {
  if (!ctx.store)
    return denial('Not available', 'Duality.town accounts can’t be reached from here right now.')
  const account = await accountOf(ctx.store, discordId)
  if (!account) return reply(noAccountCard(), true)
  if (name === 'me')
    return reply(
      meCard(
        account,
        await charactersOf(ctx.store, account.accountId),
        await campaignsOf(ctx.store, account.accountId),
      ),
      true,
    )
  if (name === 'sheet') {
    const list = await charactersOf(ctx.store, account.accountId)
    const c =
      list.find((x) => x.id === id) ??
      list.find((x) => x.name.toLowerCase() === id.trim().toLowerCase())
    if (!c) return denial('No such character', 'Pick one of yours from the list as you type.')
    return reply(characterCard(c), true)
  }
  const list = await campaignsOf(ctx.store, account.accountId)
  const g =
    list.find((x) => x.id === id) ??
    list.find((x) => x.name.toLowerCase() === id.trim().toLowerCase())
  if (!g) return denial('No such campaign', 'Pick one of yours from the list as you type.')
  return reply(campaignCard(g), true)
}

type Options = Map<string, APIApplicationCommandInteractionDataBasicOption>

const TRAIT_VALUES = new Set(TRAIT_CHOICES.map((c) => c.value))
const TRACKS = new Set<TrackName>(['hp', 'stress', 'hope', 'armor'])

/** Play from a sheet (play.ts): rolls and rests post to the channel, marks only to you. */
async function playReply(
  name: string,
  o: Options,
  i: APIInteraction,
  discordId: string,
  who: string | null,
  ctx: Ctx,
): Promise<APIInteractionResponse> {
  if (!ctx.store)
    return denial('Not available', 'Duality.town accounts can’t be reached from here right now.')
  const account = await accountOf(ctx.store, discordId)
  if (!account) return reply(noAccountCard(), true)
  const place = placeOf(i)
  const pick = optString(o, 'character')
  const answer = (card: Card | Refusal, ephemeral = false) =>
    isRefusal(card) ? denial(card.refused, card.why) : reply(card, ephemeral)
  switch (name) {
    case 'trait':
    case 'attack': {
      const trait = optString(o, 'trait')
      const weapon = optString(o, 'weapon')
      const req: SheetRoll = {
        trait: trait && TRAIT_VALUES.has(trait) ? (trait as SheetRoll['trait']) : null,
        weapon:
          name === 'attack' &&
          (weapon === 'primary' || weapon === 'secondary' || weapon === 'beastform')
            ? weapon
            : null,
        experience: optString(o, 'experience'),
        advantage: ADVANTAGE[optString(o, 'with') ?? ''] ?? null,
        difficulty: optNumber(o, 'difficulty'),
        reaction: optBool(o, 'reaction'),
      }
      if (name === 'attack' && !req.weapon)
        return denial('Which weapon?', 'Pick Primary, Secondary or Beastform.')
      return answer(await sheetRoll(ctx.store, account, pick, req, place.channelId, who))
    }
    case 'mark': {
      const what = optString(o, 'what') as TrackName | null
      if (!what || !TRACKS.has(what)) return denial('Which track?', 'Pick one from the list.')
      return answer(await mark(ctx.store, account, pick, what, optNumber(o, 'amount') ?? 0), true)
    }
    case 'damage':
      return answer(
        await takeDamage(
          ctx.store,
          account,
          pick,
          optNumber(o, 'amount') ?? 0,
          optBool(o, 'armor'),
        ),
      )
    case 'rest': {
      const moves = [optString(o, 'first'), optString(o, 'second')].filter(
        (m): m is (typeof MOVE_IDS)[number] => MOVE_IDS.some((id) => id === m),
      )
      return answer(
        await rest(
          ctx.store,
          account,
          pick,
          optString(o, 'kind') === 'long' ? 'long' : 'short',
          moves,
          place.channelId,
        ),
      )
    }
    case 'bind':
      return answer(await bind(ctx.store, account, place, optString(o, 'campaign') ?? ''))
    default:
      return answer(await unbind(ctx.store, account, place))
  }
}

/** The message menu's answer: every SRD entry the message names, each with a way to post it. */
export function termsCard(text: string, author: string | null): Card {
  const whose = author ? `${author}’s message` : 'that message'
  const terms = findTerms(text)
  if (terms.length === 0)
    return {
      accent: ACCENT.error,
      blocks: [
        {
          kind: 'text',
          content: `${title('Nothing to look up', [`In ${whose}`])}\nNo SRD name in it, as the book capitalises one. Try \`/duality lookup\`.`,
        },
      ],
    }
  const count = `${terms.length}${terms.length === MAX_TERMS ? '+' : ''}`
  return {
    accent: ACCENT.plum,
    blocks: [
      {
        kind: 'text',
        content: title(`Found in ${whose}`, [
          `${count} SRD ${terms.length === 1 ? 'entry' : 'entries'}`,
        ]),
      },
      { kind: 'separator' },
      ...terms.map((e) => ({
        kind: 'section' as const,
        content: `**[${e.name}](${urlOf(e)})**\n-# ${metaOf(e)}`,
        button: { label: 'Post', customId: encode({ action: 'show', key: keyOf(e) }) },
      })),
    ],
  }
}

// ---- Autocomplete ----------------------------------------------------------------------------

async function autocomplete(
  i: APIInteraction,
  ctx: Ctx,
): Promise<APIApplicationCommandOptionChoice[]> {
  const sub = subcommand(i)
  if (!sub) return []
  const focused = [...sub.options.values()].find((o) => 'focused' in o && o.focused)
  const query = String(value(focused) ?? '').trim()
  if (sub.name === 'lookup') return query ? search(query).map(choiceOf) : []
  const discordId = userOf(i)?.id
  if (!ctx.store || !discordId || !NEEDS_ACCOUNT.has(sub.name)) return []
  const account = await accountOf(ctx.store, discordId)
  if (!account) return []
  const q = query.toLowerCase()
  if (focused?.name === 'experience') {
    const loaded = await characterOf(
      ctx.store,
      account.accountId,
      optString(sub.options, 'character'),
    )
    return (loaded ? experiencesOf(loaded.d) : [])
      .filter((e) => e.name.toLowerCase().includes(q))
      .slice(0, 25)
      .map((e) => ({ name: `${e.name} ${signed(e.value)}`.slice(0, 100), value: String(e.index) }))
  }
  const list =
    focused?.name === 'character'
      ? (await charactersOf(ctx.store, account.accountId)).map((c) => ({
          name: `${c.name} · Level ${c.level}${c.calling ? ` ${c.calling}` : ''}`,
          value: c.id,
        }))
      : (await campaignsOf(ctx.store, account.accountId)).map((g) => ({
          name: g.name,
          value: g.id,
        }))
  return list
    .filter((c) => c.name.toLowerCase().includes(q))
    .slice(0, 25)
    .map((c) => ({ name: c.name.slice(0, 100), value: c.value.slice(0, 100) }))
}

// ---- Buttons ---------------------------------------------------------------------------------

function press(i: APIInteraction): APIInteractionResponse {
  const id = (i.data as { custom_id?: string }).custom_id ?? ''
  const p = decode(id)
  if (typeof p === 'string') return denial('Can’t do that', p)
  const presser = userOf(i)?.id
  const who = whoOf(i)
  if (!presser) return denial('Can’t do that', 'Discord didn’t say who pressed it.')
  const notYours = denial(
    'Not your roll',
    'Only whoever rolled it can roll again. Make your own with `/duality roll`.',
  )
  switch (p.action) {
    case 'roll':
      return p.owner === presser ? dualityReply(p.req, presser, who, p.private) : notYours
    case 'post':
      return reply(dualityCard(p.result, who))
    case 'dice':
      return p.owner === presser ? diceReply(p.notation, presser, who, p.private) : notYours
    case 'dpost':
      return reply(diceCard({ notation: p.notation, total: p.total, rolls: p.rolls }, who))
    case 'loot':
      return p.owner === presser ? lootReply(p.table, p.dice, presser, who, p.private) : notYours
    case 'lpost':
      return reply(lootCard(p.table, p.rolls, who))
    case 'show': {
      const entry = resolve(p.key)
      const card = entry && entryCard(entry)
      return card ? reply(card) : denial('Not found', 'That entry is no longer in the SRD data.')
    }
  }
}

/** Answer one verified interaction. */
export async function handle(i: APIInteraction, ctx: Ctx): Promise<APIInteractionResponse> {
  switch (i.type) {
    case InteractionType.Ping:
      return { type: InteractionResponseType.Pong }
    case InteractionType.ApplicationCommand:
      return execute(i, ctx)
    case InteractionType.ApplicationCommandAutocomplete:
      return {
        type: InteractionResponseType.ApplicationCommandAutocompleteResult,
        data: { choices: await autocomplete(i, ctx) },
      }
    case InteractionType.MessageComponent:
      return press(i)
    default:
      return denial('Not supported', 'The bot doesn’t answer that yet.')
  }
}
