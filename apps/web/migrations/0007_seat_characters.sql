-- A character waiting to be brought to a player's seat (src/server/tables.ts):
-- the id of one of that player's own saved characters. The next socket to the
-- table's room hands it to the room, as the player's own assigning would, and
-- clears it. Set by hand for a one-time fix; nothing in the site writes it yet.
alter table table_seats add column pending_character text;
