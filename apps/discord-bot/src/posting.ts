/**
 * Whether the bot can post in a channel. Slash commands work on a server that
 * added only them, but a session's start or a triggered countdown is a message
 * the bot itself sends: it must be a member there, and allowed to in that channel.
 */
import { ChannelType, PermissionFlagsBits } from 'discord-api-types/v10'
import { DiscordRestError, discordRest } from 'kithtown/bot/rest'

/** Discord wants the command's answer within three seconds: not knowing is better than being late. */
const ASK_MS = 1500
const THREADS = new Set<number>([
  ChannelType.AnnouncementThread,
  ChannelType.PublicThread,
  ChannelType.PrivateThread
])

/** `unset`: no token, or one Discord turned down. `unknown`: Discord did not say. */
export type Posting = 'yes' | 'no' | 'unset' | 'unknown'

export async function canPost(
  token: string | undefined,
  channelId: string,
  /** What the interaction says the bot may do in this channel: a bit field in a string. */
  permissions: string | undefined,
  fetcher?: typeof fetch
): Promise<Posting> {
  if (!token) return 'unset'
  let channel: { type?: number } | null
  try {
    channel = await Promise.race([
      discordRest(token, { fetch: fetcher }).get<{ type?: number }>(`/channels/${channelId}`),
      new Promise<null>(done => setTimeout(() => done(null), ASK_MS))
    ])
  } catch (error) {
    if (!(error instanceof DiscordRestError)) return 'unknown'
    if (error.status === 401) return 'unset'
    // Discord's own code says it is about the channel: not a member of the server, or not let in.
    return error.code !== null && (error.status === 403 || error.status === 404) ? 'no' : 'unknown'
  }
  if (channel === null) return 'unknown'
  if (permissions === undefined) return 'yes'
  const has = BigInt(permissions)
  if (has & PermissionFlagsBits.Administrator) return 'yes'
  const send = THREADS.has(channel.type ?? 0)
    ? PermissionFlagsBits.SendMessagesInThreads
    : PermissionFlagsBits.SendMessages
  return has & PermissionFlagsBits.ViewChannel && has & send ? 'yes' : 'no'
}

const MOMENTS =
  'Dice your players roll on their sheets post here. So do the start of a session, a countdown that triggers and a player who joins, unless Kith.town gave the campaign a channel for its news'

/** What a newly bound channel's GM is told of it. */
export const POSTING_SAID: Record<Posting, string> = {
  yes: `${MOMENTS}.`,
  no: `${MOMENTS}, but **the bot can’t post in this channel yet**: add it to the server again from https://duality.town/bot/, and let it view this channel and send messages in it.`,
  unset: 'Your players’ rolls don’t post here yet: posting isn’t set up on Duality.town.',
  unknown: `${MOMENTS}, if the bot may view this channel and send messages in it: Discord didn’t say just now.`
}
