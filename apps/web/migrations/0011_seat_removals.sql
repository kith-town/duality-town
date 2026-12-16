-- Players a table's GM took off here (src/server/tables.ts): Kith seating them
-- again (KithSite.seat) is refused, so a removal made here holds. Following
-- the table's own invite again brings them back, and clears the row.
create table if not exists seat_removals (
  table_id text not null references live_tables(id) on delete cascade,
  account_id text not null references accounts(account_id) on delete cascade,
  removed_at integer not null,
  primary key (table_id, account_id)
);
