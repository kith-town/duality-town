-- Players who came off a campaign here that is on Kith.town, until Kith.town has
-- heard (src/server/kithSeats.ts): they left, or its GM removed them (`removed`).
-- Told after the answer, and again hourly while Kith.town could not take it. While
-- one waits, Kith seating them (KithSite.seat) is refused unless they followed an
-- invite since. Joining here again clears it; deleting the campaign here does not.
create table if not exists seat_leaves (
  table_id text not null,
  account_id text not null references accounts(account_id) on delete cascade,
  kith_campaign_id text not null,
  removed integer not null default 0,
  left_at integer not null,
  primary key (table_id, account_id)
);
-- When they followed the GM's invite here, until Kith.town answers it: null once it has.
alter table table_seats add column invited_at integer;
-- Kith.town's own words for refusing a seat, for that player's page; null when it seated them.
alter table kith_seat_asks add column refusal text;
