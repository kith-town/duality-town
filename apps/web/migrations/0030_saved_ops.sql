-- How characters and campaigns are saved on every game site (`kithtown/saving`): as edits. Their own
-- tables stay as they are; this one keeps each edit, and how the page's resend of one is known.
-- Every saved edit, as kithtown/saving keeps them: what it changed, and what was there before.
-- A page sends an edit again under the same id when no answer came, and it counts once.
create table if not exists saved_ops (
  account_id text not null references accounts(account_id) on delete cascade,
  id text not null,
  list text not null,
  unit_id text not null,
  seq integer not null, -- the updated_at it left
  base_seq integer, -- the one it was made on
  author text not null,
  at integer not null,
  kind text not null,
  source text not null,
  patch text not null,
  unset text,
  before text not null,
  primary key (account_id, id)
);
create index if not exists saved_ops_by_unit on saved_ops (account_id, list, unit_id, seq);

-- A campaign handed to another GM (`live_tables_handed_on`) takes its edits along, as it does its
-- kept versions, under the new GM's name alone: the old one may delete their account.
CREATE TRIGGER IF NOT EXISTS live_tables_ops_handed_on
AFTER UPDATE OF owner_id ON live_tables
WHEN new.owner_id <> old.owner_id
BEGIN
  UPDATE OR REPLACE saved_ops SET account_id = new.owner_id, author = new.owner_id
    WHERE account_id = old.owner_id AND list = 'campaigns' AND unit_id = new.campaign_id;
END;
