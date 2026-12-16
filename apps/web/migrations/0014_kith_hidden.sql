-- Campaigns whose GM hid the Kith.town section from their live table's pages
-- (src/server/kith.ts): the table stays run on Kith.town, which keeps its
-- schedule and recaps, but nobody's page asks Kith.town for it and the GM gets
-- a way to show it again. Kept by GM and campaign, like kith_off, so ending the
-- table and opening it again keeps it hidden; gone with the GM's account.
create table if not exists kith_hidden (
  account_id text not null references accounts(account_id) on delete cascade,
  campaign_id text not null,
  hidden_at integer not null,
  primary key (account_id, campaign_id)
);
