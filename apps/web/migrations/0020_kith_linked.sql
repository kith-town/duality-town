-- Campaigns are kept on Kith.town, so a GM links their account to it, once,
-- before they start one here (src/server/kithStart.ts).
create table if not exists kith_linked (
  account_id text primary key references accounts(account_id) on delete cascade,
  linked_at integer not null
);
-- Since when: a campaign made before that, on any device, is saved without it.
create table if not exists kith_required (since integer not null);
insert into kith_required (since)
  select cast(unixepoch('subsec') * 1000 as integer) where not exists (select 1 from kith_required);
-- A campaign its GM picked on Kith.town for one about to be made here. Kith
-- notes the pick under the campaign's id here first, and may ask for the link
-- (KithSite.adopt) before the campaign is there: for a moment that is "ask
-- again", not a refusal. A start that failed is tried again under the same id, as
-- Kith has the pick already, and one whose answer got lost finds what it made.
-- Gone at the next pick once the campaign is made.
create table if not exists kith_picks (
  account_id text not null references accounts(account_id) on delete cascade,
  kith_campaign_id text not null,
  campaign_id text not null,
  name text not null,
  picked_at integer not null,
  primary key (account_id, kith_campaign_id)
);
