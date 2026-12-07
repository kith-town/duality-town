-- Live tables (src/server/tables.ts, docs/adr/004-live-table.md): who runs and
-- who sits at each campaign's table. What the table shares while it plays
-- (Fear, countdowns, the characters brought) is in the table's room, a
-- Durable Object; these rows only say who may open it.
--
-- One table per campaign per GM. `invite` is the secret in the invite link; a
-- new one replaces it. `name` and `gm_name` are kept for the lists of tables.
create table if not exists live_tables (
  id text primary key,
  owner_id text not null references accounts(account_id) on delete cascade,
  campaign_id text not null,
  invite text not null unique,
  name text not null default '',
  gm_name text not null default '',
  created_at integer not null,
  unique (owner_id, campaign_id)
);

create table if not exists table_seats (
  table_id text not null references live_tables(id) on delete cascade,
  account_id text not null references accounts(account_id) on delete cascade,
  joined_at integer not null,
  primary key (table_id, account_id)
);
create index if not exists table_seats_by_account on table_seats(account_id);
