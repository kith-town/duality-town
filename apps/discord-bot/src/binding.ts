/** Binding a server channel to one of the GM's campaigns, and undoing it (`/duality bind`, `unbind`). */
import type { APIInteraction } from 'discord-api-types/v10'
import type { Account } from './account'
import { ACCENT, asWritten, type Card, title } from './components'
import { bindingsOf, campaignName, namedIn, type Refusal, refuse, whichCampaign } from './play'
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
        content: `${title(`This channel plays ${asWritten(name)}`, ['Bound campaign'])}\nRolls with Fear from a character’s sheet, and rests, add to your Fear. ${POSTING_SAID[posts]} Use \`/duality unbind\` to stop.`
      }
    ]
  }
}

/** Let the channel go for one campaign: the one named, else the asker's own there, else its only one. */
export async function unbind(
  store: BotStore,
  account: Account,
  place: Place,
  campaign: string | null
): Promise<Card | Refusal> {
  const all = await bindingsOf(store, place.channelId, account.accountId)
  if (all.length === 0) return refuse('Nothing to unbind', 'This channel isn’t bound.')
  const own = all.filter(b => b.accountId === account.accountId)
  const may = canManage(place.permissions) ? all : own
  if (may.length === 0)
    return refuse(
      'Not allowed here',
      'Only the campaign’s GM, or someone who can manage the channel, can unbind it.'
    )
  const picked = campaign !== null ? namedIn(may, campaign) : own.length > 0 ? own : may
  const [b, another] = picked
  if (!b) return refuse('No such campaign here', 'Pick one from the list as you type.')
  if (another) return whichCampaign(picked)
  await store.unbind(b)
  return {
    accent: ACCENT.error,
    blocks: [
      {
        kind: 'text',
        content: `${title('Unbound', [asWritten(b.name)])}\nRolls here no longer give it Fear, and dice rolled on its players’ sheets no longer post here.`
      }
    ]
  }
}
