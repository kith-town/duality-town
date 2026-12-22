-- What staging's database alone has, run after its migrations by the staging deploy
-- (tools/workers-builds.ts) and safe to run again. Every campaign with a table there counts as
-- bound to a Discord channel, so nobody runs `/duality bind`: each gets an id of its own, made up,
-- and staging's bot posts to the one Staging channel whatever id it is given.

CREATE TRIGGER IF NOT EXISTS staging_table AFTER INSERT ON live_tables BEGIN
  INSERT INTO discord_channels (channel_id, guild_id, account_id, campaign_id, created_at)
  VALUES ('9' || printf('%016d', abs(random()) % 10000000000000000), NULL, NEW.owner_id, NEW.campaign_id, NEW.created_at);
END;
