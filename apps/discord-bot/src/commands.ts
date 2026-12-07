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
  type Sql,
} from './account'
import { ACCENT, type Button, type Card, message, notice, title } from './components'
import { decode, encode } from './customId'
import { type DiceResult, diceCard, notationProblem, rollDice } from './dice'
import {
  type Advantage,
  type DualityRequest,
  type DualityResult,
  dualityCard,
  rollDuality,
} from './duality'
import { lootCard, rollLoot } from './loot'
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
    ],
  },
  { name: MESSAGE_MENU, type: ApplicationCommandType.Message, ...REACH },
]

/** The subcommands that need a Duality.town account. */
export const NEEDS_ACCOUNT = new Set(['me', 'sheet', 'campaign'])

// ---- Reading an interaction ----------------------------------------------------------------

type Ctx = { sql: Sql | null }

const userOf = (i: APIInteraction) => i.member?.user ?? i.user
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

function dualityButtons(r: DualityResult, owner: string, isPrivate: boolean): Card['blocks'] {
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
  const problem = notationProblem(notation)
  const r = problem ? null : rollDice(notation)
  if (!r) return denial('Can’t roll that', problem ?? 'Try `2d8+3` or `1d20`.')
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
    default:
      return denial('Unknown command', 'Try `/duality lookup` or `/duality roll`.')
  }
}

async function accountReply(
  name: string,
  id: string,
  discordId: string,
  ctx: Ctx,
): Promise<APIInteractionResponse> {
  if (!ctx.sql)
    return denial('Not available', 'Duality.town accounts can’t be reached from here right now.')
  const account = await accountOf(ctx.sql, discordId)
  if (!account) return reply(noAccountCard(), true)
  if (name === 'me')
    return reply(
      meCard(
        account,
        await charactersOf(ctx.sql, account.accountId),
        await campaignsOf(ctx.sql, account.accountId),
      ),
      true,
    )
  if (name === 'sheet') {
    const list = await charactersOf(ctx.sql, account.accountId)
    const c =
      list.find((x) => x.id === id) ??
      list.find((x) => x.name.toLowerCase() === id.trim().toLowerCase())
    if (!c) return denial('No such character', 'Pick one of yours from the list as you type.')
    return reply(characterCard(c), true)
  }
  const list = await campaignsOf(ctx.sql, account.accountId)
  const g =
    list.find((x) => x.id === id) ??
    list.find((x) => x.name.toLowerCase() === id.trim().toLowerCase())
  if (!g) return denial('No such campaign', 'Pick one of yours from the list as you type.')
  return reply(campaignCard(g), true)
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
  if (!ctx.sql || !discordId || (sub.name !== 'sheet' && sub.name !== 'campaign')) return []
  const account = await accountOf(ctx.sql, discordId)
  if (!account) return []
  const list =
    sub.name === 'sheet'
      ? (await charactersOf(ctx.sql, account.accountId)).map((c) => ({
          name: `${c.name} · Level ${c.level}${c.calling ? ` ${c.calling}` : ''}`,
          value: c.id,
        }))
      : (await campaignsOf(ctx.sql, account.accountId)).map((g) => ({ name: g.name, value: g.id }))
  const q = query.toLowerCase()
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
