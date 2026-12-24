-- Kith.town keeps the campaigns that are linked to it, and this site a copy of each
-- (src/server/kithCopy.ts, docs/adr/006-kith-managed-tables.md): a higher number
-- replaces a lower one, whole. `before` is the copy it replaced, to put one back by
-- hand; `settled`, the last number whose name, GM, seats, invite and channel are
-- written on the rows here; `invite`, Kith.town's last code, whose change ends this
-- site's own old one; `waiting`, the players on it who have no account here yet.
create table if not exists kith_copies (
  table_id text primary key references live_tables(id) on delete cascade,
  link text not null,
  number integer not null,
  kith_campaign_id text not null,
  copy text not null,
  before text,
  settled integer not null default 0,
  invite text,
  waiting text not null default '[]',
  taken_at integer not null
);
create index if not exists kith_copies_invite on kith_copies(invite);

-- A linked campaign's name changes on Kith.town first, so a save here no longer
-- notes one for it (0017). Any other's is its GM's own: the table follows the save.
-- `name_taken_at` is when it got its first one, which may still be being typed.
DROP TRIGGER IF EXISTS campaigns_renamed;
DROP TRIGGER IF EXISTS campaigns_named;

CREATE TRIGGER IF NOT EXISTS campaigns_renamed
AFTER UPDATE OF body ON campaigns
WHEN new.deleted_at IS NULL AND json_valid(new.body)
BEGIN
  UPDATE live_tables SET
      name_taken_at = iif(trim(name) = '', cast(unixepoch('subsec') * 1000 AS integer), name_taken_at),
      name = trim(substr(trim(json_extract(new.body, '$.name')), 1, 80))
    WHERE owner_id = new.account_id AND campaign_id = new.id AND kith_campaign_id IS NULL
      AND trim(coalesce(json_extract(new.body, '$.name'), '')) NOT IN ('', trim(name));
END;

CREATE TRIGGER IF NOT EXISTS campaigns_named
AFTER INSERT ON campaigns
WHEN new.deleted_at IS NULL AND json_valid(new.body)
BEGIN
  UPDATE live_tables SET
      name_taken_at = iif(trim(name) = '', cast(unixepoch('subsec') * 1000 AS integer), name_taken_at),
      name = trim(substr(trim(json_extract(new.body, '$.name')), 1, 80))
    WHERE owner_id = new.account_id AND campaign_id = new.id AND kith_campaign_id IS NULL
      AND trim(coalesce(json_extract(new.body, '$.name'), '')) NOT IN ('', trim(name));
END;

-- A campaign handed on to another GM: all that is kept under the old one's account
-- goes with it in the same write, so it is never half theirs. The old GM's devices
-- drop their copy, as of one deleted.
CREATE TRIGGER IF NOT EXISTS live_tables_handed_on
AFTER UPDATE OF owner_id ON live_tables
WHEN new.owner_id <> old.owner_id
BEGIN
  INSERT INTO campaigns (account_id, id, body, updated_at, deleted_at)
    SELECT new.owner_id, c.id, c.body, c.updated_at, NULL FROM campaigns c
      WHERE c.account_id = old.owner_id AND c.id = new.campaign_id AND c.deleted_at IS NULL
    ON CONFLICT (account_id, id) DO UPDATE SET body = excluded.body,
      updated_at = max(excluded.updated_at, campaigns.updated_at), deleted_at = NULL;
  UPDATE saved_versions SET account_id = new.owner_id
    WHERE account_id = old.owner_id AND kind = 'campaign' AND item_id = new.campaign_id;
  INSERT INTO campaigns (account_id, id, body, updated_at, deleted_at)
    SELECT old.owner_id, new.campaign_id, '', unixepoch() * 1000, unixepoch() * 1000 WHERE true
    ON CONFLICT (account_id, id) DO UPDATE SET body = '', updated_at = excluded.updated_at,
      deleted_at = excluded.deleted_at;
  UPDATE discord_channels SET account_id = new.owner_id
    WHERE account_id = old.owner_id AND campaign_id = new.campaign_id;
  UPDATE OR REPLACE channels_let_go SET account_id = new.owner_id
    WHERE account_id = old.owner_id AND campaign_id = new.campaign_id;
  UPDATE OR REPLACE kith_hidden SET account_id = new.owner_id
    WHERE account_id = old.owner_id AND campaign_id = new.campaign_id;
  DELETE FROM kith_picks WHERE account_id = old.owner_id AND campaign_id = new.campaign_id;
  DELETE FROM table_seats WHERE table_id = new.id AND account_id = new.owner_id;
END;
