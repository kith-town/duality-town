-- Sign in with Kith (kithtown/worker/auth `handOff`, `HAND_OFF_TIE_SQL`):
-- each account tied to the Kith account it signs in through, as
-- `kith:<Kith's account id>`. Null until a Sign in with Kith finds the account
-- this Discord id already signs in to (a Discord id new here signs in with
-- Discord first, `claimWaiting`), or makes one for a Kith account without Discord.
alter table accounts add column central_id text;
create unique index if not exists accounts_by_central_id on accounts(central_id);
