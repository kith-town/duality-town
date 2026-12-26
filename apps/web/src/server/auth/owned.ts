/**
 * Everything an account saves here, table by table: the one list that "Download my data"
 * (`export.ts`) reads and deleting the account (`store.ts`) empties, so a new table is in both. One
 * kept out of the file says why. Feedback goes by sender, not account (`../feedback.ts`), and is
 * read there apart.
 */

/** Rows of the account itself, and rows of the tables it runs; `?1` is the account. */
const MINE = 'account_id = ?1'
const MY_TABLES = 'table_id in (select id from live_tables where owner_id = ?1)'

type Row = Record<string, unknown>

export type Owned = {
  table: string
  /** Which rows go with the account. */
  gone: string
} & (
  | {
      /** Its section of the file, and the query that reads it, its columns named as the file has them. */
      as: string
      read: string
      /** The section from its rows, where that is not the rows themselves. */
      shape?: (rows: Row[]) => unknown
    }
  | { notInFile: string }
)

function parsed(body: unknown): unknown {
  try {
    return JSON.parse(body as string)
  } catch {
    return body
  }
}

/** Saved items, each JSON body read back (kept as text where it is not JSON). */
const savedItems = (rows: Row[]) =>
  rows.map(({ body, deletedAt, ...row }) => ({
    ...row,
    body: parsed(body),
    ...(deletedAt == null ? {} : { deletedAt })
  }))

const saved = (table: 'characters' | 'campaigns'): Owned => ({
  table,
  gone: MINE,
  as: table,
  read: `select id, body, updated_at as "updatedAt", deleted_at as "deletedAt" from ${table}
    where ${MINE} order by id`,
  shape: savedItems
})

/** In the order they are deleted: the live tables last, which others are found by. */
export const OWNED: readonly Owned[] = [
  saved('characters'),
  {
    table: 'saved_versions',
    gone: MINE,
    as: 'overwrittenVersions',
    read: `select kind, item_id as id, body, updated_at as "updatedAt", kept_at as "overwrittenAt"
      from saved_versions where ${MINE} order by seq`,
    shape: savedItems
  },
  {
    table: 'discord_channels',
    gone: MINE,
    as: 'discordChannels',
    read: `select channel_id as "channelId", guild_id as "guildId", campaign_id as "campaignId",
      created_at as "boundAt" from discord_channels where ${MINE} order by channel_id`
  },
  {
    table: 'channels_let_go',
    gone: MINE,
    as: 'discordChannelsLetGo',
    read: `select channel_id as "channelId", campaign_id as "campaignId" from channels_let_go
      where ${MINE} order by channel_id, campaign_id`
  },
  saved('campaigns'),
  {
    table: 'table_seats',
    gone: `${MINE} or ${MY_TABLES}`,
    as: 'seats',
    read: `select table_id as "tableId", joined_at as "joinedAt" from table_seats
      where ${MINE} order by table_id`
  },
  {
    table: 'seat_removals',
    gone: `${MINE} or ${MY_TABLES}`,
    notInFile: 'a GM’s note of whom they took off a table'
  },
  // Kith.town's answers from before it sent copies: nothing writes it now.
  {
    table: 'kith_seat_asks',
    gone: `${MINE} or ${MY_TABLES}`,
    as: 'kithSeatAnswers',
    read: `select table_id as "tableId", kith_campaign_id as "kithCampaignId",
      answered_at as "answeredAt" from kith_seat_asks where ${MINE}
      order by table_id, kith_campaign_id`
  },
  { table: 'kith_copies', gone: MY_TABLES, notInFile: 'a copy of what Kith.town keeps' },
  {
    table: 'kith_linked',
    gone: MINE,
    as: 'kithLinkedAt',
    read: `select linked_at as at from kith_linked where ${MINE}`,
    shape: ([row]) => row?.at ?? null
  },
  {
    table: 'kith_picks',
    gone: MINE,
    as: 'kithPicks',
    read: `select campaign_id as "campaignId", kith_campaign_id as "kithCampaignId", name,
      picked_at as "pickedAt" from kith_picks where ${MINE} order by picked_at`
  },
  {
    table: 'live_tables',
    gone: 'owner_id = ?1',
    as: 'tablesYouRun',
    read: `select id, campaign_id as "campaignId", name, gm_name as "gmName",
      created_at as "createdAt", kith_campaign_id as "kithCampaignId"
      from live_tables where owner_id = ?1 order by id`
  }
]
