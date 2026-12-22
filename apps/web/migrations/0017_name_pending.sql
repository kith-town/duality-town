-- A campaign's name is Kith.town's (src/server/kithName.ts). `name_pending` is
-- the one its GM gave it here that Kith has not taken yet, or null;
-- `name_asked_at`, when Kith was last being asked, so two saves close together
-- ask one after the other; `name_taken_at`, when Kith last took one.
--
-- The triggers note the name in the save's own write, so no save goes without it.
-- Back to the name the table has, nothing waits; unless another waited, which
-- Kith may have taken. A blank name is no name. The first copy a device sends of
-- a campaign Kith has already renames nothing.
alter table live_tables add column name_pending text;
alter table live_tables add column name_asked_at integer;
alter table live_tables add column name_taken_at integer;

-- Until now a table heard of a rename only when it was opened again.
update live_tables set name = (
    select trim(json_extract(iif(json_valid(c.body), c.body, '{}'), '$.name')) from campaigns c
    where c.account_id = live_tables.owner_id and c.id = live_tables.campaign_id)
  where exists (select 1 from campaigns c
    where c.account_id = live_tables.owner_id and c.id = live_tables.campaign_id
      and c.deleted_at is null
      and trim(coalesce(json_extract(iif(json_valid(c.body), c.body, '{}'), '$.name'), '')) <> '');

CREATE TRIGGER IF NOT EXISTS campaigns_renamed
AFTER UPDATE OF body ON campaigns
WHEN new.deleted_at IS NULL AND old.deleted_at IS NULL
  AND json_valid(new.body) AND json_valid(old.body)
BEGIN
  UPDATE live_tables SET name_pending = iif(
      name_pending IS NULL AND trim(name) = trim(json_extract(new.body, '$.name')),
      NULL, trim(json_extract(new.body, '$.name')))
    WHERE owner_id = new.account_id AND campaign_id = new.id
      AND trim(coalesce(json_extract(new.body, '$.name'), '')) <> ''
      AND (trim(name) = '' OR trim(json_extract(new.body, '$.name'))
        <> trim(coalesce(json_extract(old.body, '$.name'), '')));
END;

CREATE TRIGGER IF NOT EXISTS campaigns_named
AFTER INSERT ON campaigns
WHEN new.deleted_at IS NULL AND json_valid(new.body)
BEGIN
  UPDATE live_tables SET name_pending = trim(json_extract(new.body, '$.name'))
    WHERE owner_id = new.account_id AND campaign_id = new.id
      AND trim(coalesce(json_extract(new.body, '$.name'), '')) NOT IN ('', trim(name))
      AND (trim(name) = '' OR kith_campaign_id IS NULL);
END;
