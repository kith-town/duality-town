/** A table room's own storage (`./room.ts`). */

/** Each entry runs once, in order; the room's schema version is how many have run. */
export const MIGRATIONS = [
  `create table if not exists meta (key text primary key, value text not null);
   create table if not exists seats (
     account_id text primary key,
     name text not null,
     character text,
     joined_at integer not null
   );`,
  `create table if not exists suggestions (
     id text primary key,
     account_id text not null,
     body text not null,
     at integer not null
   );`,
  `create table if not exists rolls (
     id text primary key,
     body text not null,
     at integer not null
   );
   create table if not exists answers (
     id text primary key,
     account_id text not null,
     applied integer not null,
     at integer not null
   );`
]
