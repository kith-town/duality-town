-- The last ten overwritten versions of each saved character and campaign, so
-- work lost to an overwrite can be put back by hand (docs/ops/undo.md). No page
-- reads them. The triggers keep them, so every writer is covered: the site's
-- saves, the Discord bot's and any added later.
--
-- A browser saves within a moment of each edit, so keeping every overwrite would
-- hold a minute of play. One is kept when none was in the last ten minutes, or
-- in the last one when the new body is at least 200 characters shorter, the mark
-- of lost text. So a smaller loss soon after a kept version is not covered. An
-- account's versions stay under 5 million characters in all,
-- oldest out first, so its download fits in a Worker's memory. Deleting a
-- character or campaign takes its versions too.
create table if not exists saved_versions (
  seq integer primary key autoincrement,
  account_id text not null references accounts(account_id) on delete cascade,
  kind text not null, -- 'character' or 'campaign'
  item_id text not null,
  body text not null,
  updated_at integer not null, -- the version's own
  kept_at integer not null -- when it was overwritten
);
create index if not exists saved_versions_item on saved_versions (account_id, kind, item_id, seq);

CREATE TRIGGER IF NOT EXISTS characters_keep_version
AFTER UPDATE OF body ON characters
WHEN new.deleted_at IS NULL AND old.deleted_at IS NULL AND new.body <> old.body
  AND NOT EXISTS (
    SELECT 1 FROM saved_versions v WHERE v.account_id = old.account_id AND v.kind = 'character'
      AND v.item_id = old.id AND v.kept_at > unixepoch() * 1000
        - iif(length(new.body) <= length(old.body) - 200, 60000, 600000))
BEGIN
  INSERT INTO saved_versions (account_id, kind, item_id, body, updated_at, kept_at)
    VALUES (old.account_id, 'character', old.id, old.body, old.updated_at, unixepoch() * 1000);
  DELETE FROM saved_versions WHERE account_id = old.account_id AND kind = 'character'
    AND item_id = old.id AND seq NOT IN (
      SELECT seq FROM saved_versions WHERE account_id = old.account_id AND kind = 'character'
        AND item_id = old.id ORDER BY seq DESC LIMIT 10);
  DELETE FROM saved_versions WHERE seq IN (
    SELECT seq FROM (
      SELECT seq, sum(length(body)) OVER (ORDER BY seq DESC) AS held
        FROM saved_versions WHERE account_id = old.account_id)
    WHERE held > 5000000);
END;

CREATE TRIGGER IF NOT EXISTS campaigns_keep_version
AFTER UPDATE OF body ON campaigns
WHEN new.deleted_at IS NULL AND old.deleted_at IS NULL AND new.body <> old.body
  AND NOT EXISTS (
    SELECT 1 FROM saved_versions v WHERE v.account_id = old.account_id AND v.kind = 'campaign'
      AND v.item_id = old.id AND v.kept_at > unixepoch() * 1000
        - iif(length(new.body) <= length(old.body) - 200, 60000, 600000))
BEGIN
  INSERT INTO saved_versions (account_id, kind, item_id, body, updated_at, kept_at)
    VALUES (old.account_id, 'campaign', old.id, old.body, old.updated_at, unixepoch() * 1000);
  DELETE FROM saved_versions WHERE account_id = old.account_id AND kind = 'campaign'
    AND item_id = old.id AND seq NOT IN (
      SELECT seq FROM saved_versions WHERE account_id = old.account_id AND kind = 'campaign'
        AND item_id = old.id ORDER BY seq DESC LIMIT 10);
  DELETE FROM saved_versions WHERE seq IN (
    SELECT seq FROM (
      SELECT seq, sum(length(body)) OVER (ORDER BY seq DESC) AS held
        FROM saved_versions WHERE account_id = old.account_id)
    WHERE held > 5000000);
END;

CREATE TRIGGER IF NOT EXISTS characters_drop_versions
AFTER UPDATE OF deleted_at ON characters
WHEN new.deleted_at IS NOT NULL
BEGIN
  DELETE FROM saved_versions
    WHERE account_id = old.account_id AND kind = 'character' AND item_id = old.id;
END;

CREATE TRIGGER IF NOT EXISTS campaigns_drop_versions
AFTER UPDATE OF deleted_at ON campaigns
WHEN new.deleted_at IS NOT NULL
BEGIN
  DELETE FROM saved_versions
    WHERE account_id = old.account_id AND kind = 'campaign' AND item_id = old.id;
END;
