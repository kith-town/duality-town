-- contract: no deployed Worker reads or writes these tables. The code that did is out of production
-- since 2026-12-27 (f08cfde), and each is empty there and on staging.
--
-- The hand-over trigger (0022) still named `kith_hidden`, so it is made again without it. Nothing
-- else in it changes.
drop trigger if exists live_tables_handed_on;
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
  DELETE FROM kith_picks WHERE account_id = old.owner_id AND campaign_id = new.campaign_id;
  DELETE FROM table_seats WHERE table_id = new.id AND account_id = new.owner_id;
END;

drop table character_shares;
drop table kith_hidden;
drop table kith_off;
drop table seat_leaves;
drop table kith_seat_asks;
