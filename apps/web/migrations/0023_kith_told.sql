-- Whether Kith.town has heard what a seated player plays (src/server/kithCharacter.ts):
-- `kith_told` is the campaign there that has, null while one is still to hear it, and
-- `kith_tried_at` when it was last told. Every seat starts untold, so the hourly run
-- (src/server/kithUntold.ts) says the characters brought before Kith.town was told of any.
alter table table_seats add column kith_told text;
alter table table_seats add column kith_tried_at integer not null default 0;

-- What was told to a campaign holds only while the table is linked to it: nothing is said of a
-- character that changes in between.
CREATE TRIGGER IF NOT EXISTS live_tables_kith_told
AFTER UPDATE OF kith_campaign_id ON live_tables
WHEN new.kith_campaign_id IS NOT old.kith_campaign_id
BEGIN
  UPDATE table_seats SET kith_told = NULL WHERE table_id = new.id AND kith_told IS NOT NULL;
END;
