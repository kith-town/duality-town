-- Campaigns may share a Discord channel (Jrvs, 2026-12-31), so a binding is a channel's and a
-- campaign's, where a channel alone was the key. SQLite cannot change a primary key, so the table is
-- made again, every row as it was. The two triggers that name it would stop the rename: one is made
-- again below, and staging's by staging.sql, run after every migration.
-- contract: the table comes back in the same transaction under its own name with the same columns.
-- A deployed Worker reads it as before. Its two binds name the old key and fail until the new Worker
-- is out: `/duality bind` answers to try again later, and Kith.town's channel is tried again.
drop trigger if exists live_tables_handed_on;
drop trigger if exists staging_table;
create table discord_channels_next (
  channel_id text not null,
  guild_id text,
  account_id text not null references accounts(account_id) on delete cascade,
  campaign_id text not null,
  created_at integer not null,
  kith_table text,
  primary key (channel_id, account_id, campaign_id)
);
insert into discord_channels_next
  (channel_id, guild_id, account_id, campaign_id, created_at, kith_table)
  select channel_id, guild_id, account_id, campaign_id, created_at, kith_table from discord_channels;
drop table discord_channels;
alter table discord_channels_next rename to discord_channels;
create index discord_channels_by_account on discord_channels(account_id);

CREATE TRIGGER IF NOT EXISTS live_tables_handed_on
AFTER UPDATE OF owner_id ON live_tables
WHEN new.owner_id <> old.owner_id
BEGIN
  INSERT INTO campaigns (account_id, id, body, updated_at, deleted_at)
    SELECT new.owner_id, c.id, c.body, c.updated_at, NULL FROM campaigns c
      WHERE c.account_id = old.owner_id AND c.id = new.campaign_id AND c.deleted_at IS NULL
    ON CONFLICT (account_id, id) DO UPDATE SET body = excluded.body,
      updated_at = max(excluded.updated_at, campaigns.updated_at), deleted_at = NULL;
  UPDATE saved_versions SET account_id = new.owner_id
    WHERE account_id = old.owner_id AND kind = 'campaign' AND item_id = new.campaign_id;
  INSERT INTO campaigns (account_id, id, body, updated_at, deleted_at)
    SELECT old.owner_id, new.campaign_id, '', unixepoch() * 1000, unixepoch() * 1000 WHERE true
    ON CONFLICT (account_id, id) DO UPDATE SET body = '', updated_at = excluded.updated_at,
      deleted_at = excluded.deleted_at;
  UPDATE OR REPLACE discord_channels SET account_id = new.owner_id
    WHERE account_id = old.owner_id AND campaign_id = new.campaign_id;
  UPDATE OR REPLACE channels_let_go SET account_id = new.owner_id
    WHERE account_id = old.owner_id AND campaign_id = new.campaign_id;
  DELETE FROM kith_starts WHERE account_id = old.owner_id AND site_campaign_id = new.campaign_id;
  DELETE FROM table_seats WHERE table_id = new.id AND account_id = new.owner_id;
END;
