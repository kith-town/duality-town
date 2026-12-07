-- Read-only links to a saved character (src/server/shares.ts). A link is a
-- random token that names one account's character; whoever holds it can read
-- that character's sheet and nothing else. One link per character: sharing
-- again gives the same link, and stopping deletes the row, so the old link
-- stops working. Numbered 0005: 0004 is the live table's (PR 29).
create table if not exists character_shares (
  token text primary key,
  account_id text not null references accounts(account_id) on delete cascade,
  character_id text not null,
  created_at integer not null,
  unique (account_id, character_id)
);
