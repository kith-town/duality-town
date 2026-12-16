-- Campaigns whose GM took their live table off Kith.town for good
-- (src/server/kith.ts), kept by GM and campaign so ending the table and opening
-- it again keeps it off. Kith linking it again is refused (KithSite.adopt,
-- KithSite.provision, a hand link), and its Kith.town side is never asked for
-- again. `kith_campaign_id` is the Kith table it was linked to then, if any, so
-- Kith provisioning that table again makes nothing new.
create table if not exists kith_off (
  account_id text not null references accounts(account_id) on delete cascade,
  campaign_id text not null,
  kith_campaign_id text,
  off_at integer not null,
  primary key (account_id, campaign_id)
);

-- The Kith table Kith made for a live table's campaign when this site asked
-- (`setUpOnKith`), before Kith links it; taking it off records it in kith_off.
-- Tables already here were brought onto Kith by its back-port, or their GM
-- unlinked them by hand: that table is never asked ('' says so, naming no Kith
-- table). Only kith_off keeps a campaign off for good, through a table made again.
alter table live_tables add column kith_asked_id text;
update live_tables set kith_asked_id = coalesce(kith_campaign_id, '');
