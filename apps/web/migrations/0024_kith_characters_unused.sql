-- Kith.town asks who plays whom each time it shows it (src/server/kithPlayed.ts), so nothing keeps
-- what it was told. Emptied now, as deleting an account no longer does; the table and
-- `table_seats.kith_told` and `kith_tried_at` go once no code in production names them.
delete from kith_characters;
