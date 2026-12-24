/** Binding a server channel to one of the GM's campaigns, and undoing it (`/duality bind`, `unbind`). */
import type { APIInteraction } from 'discord-api-types/v10'
import type { Account } from './account'
import { ACCENT, asWritten, type Card, title } from './components'
import { bindingOf, campaignName, type Refusal, refuse } from './play'
import { canPost, POSTING_SAID } from './posting'
import type { BotStore } from './store'

/** Where it was asked: the channel, its server, and what the asker and the bot may do there. */
export const placeOf = (i: APIInteraction) => ({
  channelId: i.channel?.id ?? i.channel_id ?? null,
  guildId: i.guild_id ?? null,
  permissions: i.member?.permissions,
  botPermissions: i.app_permissions as string | undefined
})
type Place = ReturnType<typeof placeOf>

/** Manage Channels, as Discord writes the member's permissions: a bit field in a string. */
const MANAGE_CHANNELS = 1n << 4n

export function canManage(permissions: string | undefined): boolean {
  try {
    return permissions !== undefined && (BigInt(permissions) & MANAGE_CHANNELS) !== 0n
  } catch {
    return false
  }
}

export async function bind(
  store: BotStore,
  account: Account,
  place: Place,
  campaignId: string,
  token?: string
): Promise<Card | Refusal> {
  if (!place.channelId || !place.guildId)
    return refuse('Bind it in a server', 'A campaign binds to a channel on a server, not a DM.')
  if (!canManage(place.permissions))
    return refuse('Not allowed here', 'Binding a channel needs the Manage Channels permission.')
  const list = await store.campaigns(account.accountId)
  const want = campaignId.trim().toLowerCase()
  const row =
    list.find(r => r.id === campaignId) ??
    list.find(r => {
      try {
        return campaignName(JSON.parse(r.body)).toLowerCase() === want
      } catch {
        return false
      }
    })
  if (!row) return refuse('No such campaign', 'Pick one of yours from the list as you type.')
  const name = campaignName(JSON.parse(row.body))
  const bound = await store.bind({
    channelId: place.channelId,
    guildId: place.guildId,
    accountId: account.accountId,
    campaignId: row.id
  })
  if (!bound)
    return refuse('Can’t bind yet', 'Binding isn’t set up on Duality.town yet. Try again later.')
  const posts = await canPost(token, place.channelId, place.botPermissions)
  return {
    accent: ACCENT.fear,
    blocks: [
      {
        kind: 'text',
        content: `${title(`This channel plays ${asWritten(name)}`, ['Bound campaign'])}\nA roll with Fear made from a sheet here gives you a Fear, and a rest gives you the Fear the rest calls for. ${POSTING_SAID[posts]} \`/duality unbind\` stops it all.`
      }
    ]
  }
}

export async function unbind(
  store: BotStore,
  account: Account,
  place: Place
): Promise<Card | Refusal> {
  const b = await bindingOf(store, place.channelId)
  if (!b || !place.channelId) return refuse('Nothing to unbind', 'This channel isn’t bound.')
  if (b.accountId !== account.accountId && !canManage(place.permissions))
    return refuse(
      'Not allowed here',
      'Only the campaign’s GM, or someone who can manage the channel, can unbind it.'
    )
  await store.unbind(place.channelId)
  return {
    accent: ACCENT.error,
    blocks: [
      {
        kind: 'text',
        content: `${title('Unbound', ['This channel'])}\nRolls here no longer give a campaign Fear, and dice rolled on its players’ sheets no longer post here.`
      }
    ]
  }
}
