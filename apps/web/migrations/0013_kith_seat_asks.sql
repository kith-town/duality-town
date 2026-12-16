-- A player's seat at a Kith table, answered by Kith.town (ADR-006,
-- src/server/kith.ts `seatOnKith`): Kith seated them (at their join, by Kith's
-- own seat, or as they opened the table while Kith hid it) or refused them
-- (removed there, full). Opening the table asks Kith for a seat only where no
-- answer is kept for that Kith table, so a player who left it on Kith.town
-- (their record there stays) is never put back by a page view, and a refused
-- one is not asked on every view. A join here always asks, clearing what was
-- kept. Empty at first: a player seated at their join who left the Kith table
-- before this is seated once more the next time they open the table. Kept per Kith table,
-- so a new link asks again; gone with the seat's table or the account.
create table if not exists kith_seat_asks (
  table_id text not null,
  account_id text not null references accounts(account_id) on delete cascade,
  kith_campaign_id text not null,
  answered_at integer not null,
  primary key (table_id, account_id, kith_campaign_id)
);
