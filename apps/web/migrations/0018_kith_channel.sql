-- Where a campaign's Discord channel came from (`bindKithChannel`, src/server/kith.ts).
--
-- `discord_channels.kith_table`: the table Kith.town's channel was bound for, or null when
-- bound by hand, which Kith.town leaves be while that campaign is there: one deleted, or
-- hidden (ADR-006), gives its channel up either way. Bindings from before count as by hand.
--
-- `channels_let_go`: a channel let go with `/duality unbind`, for the campaign it was bound
-- to. Kith.town never binds it there again; `/duality bind` does.
alter table discord_channels add column kith_table text;

create table channels_let_go (
  account_id text not null,
  campaign_id text not null,
  channel_id text not null,
  primary key (account_id, campaign_id, channel_id)
);
