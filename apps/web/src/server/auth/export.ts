/**
 * Everything the account saved here, for "Download my data"
 * (`GET /auth/export-account/`, the kit's `exportAccount`). It reads the same
 * rows `forgetSavedRows` and `dropFeedbackOf` delete, so what a player can
 * download is what deleting the account takes away. Share tokens and table
 * invites stay out: they open a sheet or a seat, and a copy of the file must
 * never be a way in. Each section is its own key, so one can move out alone
 * (to Kith's export, say) when the site stops holding it.
 */
import type { Sql } from '../db'

type Saved = { id: string; body: string; updated_at: number; deleted_at: number | null }

/** A saved character or campaign, its JSON body read back (kept as text where it is not JSON). */
function savedOf(row: Saved): Record<string, unknown> {
  return {
    id: row.id,
    body: parsed(row.body),
    updatedAt: row.updated_at,
    ...(row.deleted_at === null ? {} : { deletedAt: row.deleted_at })
  }
}

function parsed(body: string): unknown {
  try {
    return JSON.parse(body)
  } catch {
    return body
  }
}

/** The account's data by section (`accountId` is the sign-in's, `discordId` its Discord id). */
export async function exportSavedRows(
  sql: Sql,
  who: { accountId: string; discordId: string }
): Promise<Record<string, unknown>> {
  const { accountId, discordId } = who
  const [
    characters,
    campaigns,
    shared,
    tables,
    seats,
    channels,
    letGo,
    feedback,
    offKith,
    hidden,
    asks,
    versions,
    linked,
    picks
  ] = await Promise.all([
    sql.all<Saved>(
      'select id, body, updated_at, deleted_at from characters where account_id = ? order by id',
      accountId
    ),
    sql.all<Saved>(
      'select id, body, updated_at, deleted_at from campaigns where account_id = ? order by id',
      accountId
    ),
    sql.all<{ character_id: string; created_at: number }>(
      'select character_id, created_at from character_shares where account_id = ? order by character_id',
      accountId
    ),
    sql.all<{
      id: string
      campaign_id: string
      name: string
      gm_name: string
      created_at: number
      kith_campaign_id: string | null
    }>(
      'select id, campaign_id, name, gm_name, created_at, kith_campaign_id from live_tables where owner_id = ? order by id',
      accountId
    ),
    sql.all<{ table_id: string; joined_at: number; pending_character: string | null }>(
      'select table_id, joined_at, pending_character from table_seats where account_id = ? order by table_id',
      accountId
    ),
    sql.all<{
      channel_id: string
      guild_id: string | null
      campaign_id: string
      created_at: number
    }>(
      'select channel_id, guild_id, campaign_id, created_at from discord_channels where account_id = ? order by channel_id',
      accountId
    ),
    sql.all<{ channel_id: string; campaign_id: string }>(
      'select channel_id, campaign_id from channels_let_go where account_id = ? order by channel_id, campaign_id',
      accountId
    ),
    sql.all<{
      kind: string
      text: string | null
      page: string | null
      created_at: number
      issue: number | null
    }>(
      'select kind, text, page, created_at, issue from feedback where sender in (?, ?) order by created_at',
      discordId,
      accountId
    ),
    sql.all<{ campaign_id: string; kith_campaign_id: string | null; off_at: number }>(
      'select campaign_id, kith_campaign_id, off_at from kith_off where account_id = ? order by campaign_id',
      accountId
    ),
    sql.all<{ campaign_id: string; hidden_at: number }>(
      'select campaign_id, hidden_at from kith_hidden where account_id = ? order by campaign_id',
      accountId
    ),
    sql.all<{ table_id: string; kith_campaign_id: string; answered_at: number }>(
      'select table_id, kith_campaign_id, answered_at from kith_seat_asks where account_id = ? order by table_id, kith_campaign_id',
      accountId
    ),
    sql.all<Omit<Saved, 'deleted_at'> & { kind: string; kept_at: number }>(
      'select kind, item_id as id, body, updated_at, kept_at from saved_versions where account_id = ? order by seq',
      accountId
    ),
    sql.all<{ linked_at: number }>(
      'select linked_at from kith_linked where account_id = ?',
      accountId
    ),
    sql.all<{ campaign_id: string; kith_campaign_id: string; name: string; picked_at: number }>(
      'select campaign_id, kith_campaign_id, name, picked_at from kith_picks where account_id = ? order by picked_at',
      accountId
    )
  ])
  return {
    characters: characters.map(savedOf),
    campaigns: campaigns.map(savedOf),
    sharedCharacters: shared.map(s => ({ characterId: s.character_id, sharedAt: s.created_at })),
    tablesYouRun: tables.map(t => ({
      id: t.id,
      campaignId: t.campaign_id,
      name: t.name,
      gmName: t.gm_name,
      createdAt: t.created_at,
      kithCampaignId: t.kith_campaign_id
    })),
    seats: seats.map(s => ({
      tableId: s.table_id,
      joinedAt: s.joined_at,
      pendingCharacter: s.pending_character
    })),
    discordChannels: channels.map(c => ({
      channelId: c.channel_id,
      guildId: c.guild_id,
      campaignId: c.campaign_id,
      boundAt: c.created_at
    })),
    discordChannelsLetGo: letGo.map(c => ({
      channelId: c.channel_id,
      campaignId: c.campaign_id
    })),
    campaignsOffKithTown: offKith.map(o => ({
      campaignId: o.campaign_id,
      kithCampaignId: o.kith_campaign_id,
      offAt: o.off_at
    })),
    campaignsKithSectionHidden: hidden.map(h => ({
      campaignId: h.campaign_id,
      hiddenAt: h.hidden_at
    })),
    kithSeatAnswers: asks.map(a => ({
      tableId: a.table_id,
      kithCampaignId: a.kith_campaign_id,
      answeredAt: a.answered_at
    })),
    kithLinkedAt: linked[0]?.linked_at ?? null,
    kithPicks: picks.map(p => ({
      campaignId: p.campaign_id,
      kithCampaignId: p.kith_campaign_id,
      name: p.name,
      pickedAt: p.picked_at
    })),
    overwrittenVersions: versions.map(v => ({
      kind: v.kind,
      ...savedOf({ ...v, deleted_at: null }),
      overwrittenAt: v.kept_at
    })),
    feedback: feedback.map(f => ({
      kind: f.kind,
      text: f.text,
      page: f.page,
      sentAt: f.created_at,
      issue: f.issue
    }))
  }
}
