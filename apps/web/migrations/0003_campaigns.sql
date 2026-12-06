-- Campaigns an account keeps as their GM (src/server/campaigns.ts). `body` is
-- the campaign's own JSON (src/campaigns/campaign.ts), kept whole: the server
-- reads only its id and `updatedAt`. A deleted campaign stays as a row with
-- `deleted_at` set and an empty body, so every other device drops its copy.
create table if not exists campaigns (
  account_id text not null references accounts(account_id) on delete cascade,
  id text not null,
  body text not null,
  updated_at integer not null,
  deleted_at integer,
  primary key (account_id, id)
);
