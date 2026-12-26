-- What kept account of the characters Kith.town was told of (0021, 0023). It asks for them now, and
-- no code names these any more.
-- contract: the code that named them left with PR 336, in production since Dec 26 2026 (785260a).
drop trigger if exists live_tables_kith_told;
drop table if exists kith_characters;
alter table table_seats drop column kith_told;
alter table table_seats drop column kith_tried_at;
