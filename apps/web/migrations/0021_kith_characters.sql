-- Whose character here may be on their seat at a Kith.town campaign (src/server/kithCharacter.ts):
-- only then does playing none take it off again. `unsure` when Kith.town has not answered to
-- taking it, so it may still land late.
create table if not exists kith_characters (
  kith_campaign_id text not null,
  account_id text not null references accounts(account_id) on delete cascade,
  unsure integer not null default 0,
  primary key (kith_campaign_id, account_id)
);
-- Until now every one played at a linked campaign was put there, unmarked. Kith.town knows which
-- site each came from (checked in production, Dec 23), so it takes this site's off when asked.
insert or ignore into kith_characters (kith_campaign_id, account_id)
  select t.kith_campaign_id, s.account_id
    from table_seats s join live_tables t on t.id = s.table_id
    where t.kith_campaign_id is not null;
