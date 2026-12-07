-- Discord channels bound to a campaign by its GM (`/duality bind`, apps/discord-bot/src/play.ts).
-- In a bound channel, a sheet roll with Fear and a rest give that campaign's GM
-- their Fear. One campaign per channel; binding again replaces it.
create table if not exists discord_channels (
  channel_id text primary key,
  guild_id text,
  account_id text not null references accounts(account_id) on delete cascade,
  campaign_id text not null,
  created_at integer not null
);
create index if not exists discord_channels_by_account on discord_channels(account_id);
