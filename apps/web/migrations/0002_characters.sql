-- Characters an account has saved (src/server/characters.ts). `body` is the
-- builder's own JSON (src/builder/character.ts), kept whole: the server reads
-- only its id and `updatedAt`. A deleted character stays as a row with
-- `deleted_at` set and an empty body, so every other device drops its copy.
create table if not exists characters (
  account_id text not null references accounts(account_id) on delete cascade,
  id text not null,
  body text not null,
  updated_at integer not null,
  deleted_at integer,
  primary key (account_id, id)
);
