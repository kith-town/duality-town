-- A private character (src/server/shares.ts): its link shows nothing to
-- anyone, owner included, until the owner makes it public again. Every saved
-- character's link is public unless this is set.
alter table character_shares add column private integer not null default 0;
