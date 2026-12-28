-- Kith.town's campaigns are kept the way every game site keeps them (`kithCampaigns` of
-- kithtown/kith/worker, src/server/kithTables.ts). Everything kept so far is copied across below;
-- the tables and columns it was in stay as they were, read by nothing.
--
-- The campaigns here that are kept on Kith.town (kithtown/kith/worker).
--
-- `id` is this site's own key for the campaign. `kith_campaign_id`: the one it is linked to, or
-- null. `asked_id`: the one Kith.town made for it, linked once its GM signs in there.
-- `let_alone`: Kith.town let it go, so it is not asked for from here again. `taken_off`: its GM
-- took it off Kith.town for good (the campaign it had there, or ''), and Kith.town is refused too.
--
-- The rest is Kith.town's copy, whole and numbered: a higher `number` replaces a lower one.
-- `link` is null without one, and `let_go` the last link it had, so a late copy links nothing.
-- `before` is the copy it replaced, to put one back by hand; `settled`, the last number written
-- into the campaign; `invite`, Kith.town's last code; `waiting`, its players with no account here.
-- `channel_id` is the Discord channel Kith.town last gave it, once bound, and `channel_tried` one
-- that could not be, asked about again an hour after `channel_tried_at`.
create table if not exists kith_campaigns (
  id text primary key,
  kith_campaign_id text,
  linked_at integer,
  asked_id text,
  let_alone integer not null default 0,
  taken_off text,
  link text,
  number integer not null default 0,
  copy text,
  before text,
  settled integer not null default 0,
  invite text,
  waiting text not null default '[]',
  let_go text,
  taken_at integer,
  channel_id text,
  channel_tried text,
  channel_tried_at integer
);
create index if not exists kith_campaigns_by_kith on kith_campaigns(kith_campaign_id);
create index if not exists kith_campaigns_by_invite on kith_campaigns(invite);

-- Kith.town's campaigns that are hidden, there and here, until whoever ran them signs in there again.
create table if not exists kith_away (
  kith_campaign_id text primary key,
  away_at integer not null
);

-- Who said yes to keeping their campaigns on Kith.town, asked once before their first.
create table if not exists kith_members (
  account_id text primary key references accounts(account_id) on delete cascade,
  linked_at integer not null
);

-- A campaign about to be made here for one on Kith.town: its GM picked it, or Kith.town asked.
-- The id is chosen first, so a try cut short is finished under the same one, and two at once make
-- one campaign. `made_at` once it is here.
create table if not exists kith_starts (
  account_id text not null references accounts(account_id) on delete cascade,
  kith_campaign_id text not null,
  site_campaign_id text not null,
  name text not null,
  picked_at integer not null,
  made_at integer,
  primary key (account_id, kith_campaign_id)
);
create index if not exists kith_starts_by_campaign on kith_starts(site_campaign_id);

-- Who left a campaign here, or was taken off it, by Kith.town's name for them, which outlives
-- their account here: no copy of one that has ended seats them again.
create table if not exists kith_players_off (
  id text not null,
  person text not null,
  off_at integer not null,
  primary key (id, person)
);

-- They go with the campaign, also where its GM's account is deleted by hand (docs/ops/undo.md).
CREATE TRIGGER IF NOT EXISTS live_tables_off_kith
AFTER DELETE ON live_tables
BEGIN
  DELETE FROM kith_campaigns WHERE id = old.id;
  DELETE FROM kith_players_off WHERE id = old.id;
END;

-- '' in `kith_asked_id` said never to ask for it; while linked, it said nothing any more.
-- A channel its GM let go of is noted as had already, so it is not bound again.
insert into kith_campaigns (id, kith_campaign_id, linked_at, asked_id, let_alone, link, number, copy,
    before, settled, invite, waiting, taken_at, channel_id)
  select t.id, t.kith_campaign_id, iif(t.kith_campaign_id is null, null, coalesce(k.taken_at, t.created_at)),
    iif(t.kith_campaign_id is null, nullif(t.kith_asked_id, ''), null),
    iif(t.kith_campaign_id is null and t.kith_asked_id = '', 1, 0),
    iif(t.kith_campaign_id is null, null, k.link), coalesce(k.number, 0),
    k.copy, k.before, coalesce(k.settled, 0), k.invite,
    iif(t.kith_campaign_id is null, '[]', coalesce(k.waiting, '[]')), k.taken_at,
    coalesce(
      (select d.channel_id from discord_channels d where d.kith_table = t.id
        order by d.created_at desc limit 1),
      (select g.channel_id from channels_let_go g where g.account_id = t.owner_id
        and g.campaign_id = t.campaign_id and g.channel_id = json_extract(k.copy, '$.channel.channelId')))
  from live_tables t left join kith_copies k on k.table_id = t.id
  where t.kith_campaign_id is not null or t.kith_asked_id is not null
  on conflict do nothing;

insert into kith_members (account_id, linked_at)
  select account_id, linked_at from kith_linked where true on conflict do nothing;

insert into kith_starts (account_id, kith_campaign_id, site_campaign_id, name, picked_at, made_at)
  select p.account_id, p.kith_campaign_id, p.campaign_id, p.name, p.picked_at,
    (select c.updated_at from campaigns c where c.account_id = p.account_id and c.id = p.campaign_id)
  from kith_picks p where true on conflict do nothing;

insert into kith_players_off (id, person, off_at)
  select r.table_id, coalesce(a.discord_id, 'account:' || substr(a.central_id, 6)), r.removed_at
  from seat_removals r join accounts a on a.account_id = r.account_id
  where a.discord_id is not null or a.central_id like 'kith:%' on conflict do nothing;

-- A save of a linked campaign renames nothing: these three now ask the table above.

DROP TRIGGER IF EXISTS campaigns_renamed;
DROP TRIGGER IF EXISTS campaigns_named;

CREATE TRIGGER IF NOT EXISTS campaigns_renamed
AFTER UPDATE OF body ON campaigns
WHEN new.deleted_at IS NULL AND json_valid(new.body)
BEGIN
  UPDATE live_tables SET
      name_taken_at = iif(trim(name) = '', cast(unixepoch('subsec') * 1000 AS integer), name_taken_at),
      name = trim(substr(trim(json_extract(new.body, '$.name')), 1, 80))
    WHERE owner_id = new.account_id AND campaign_id = new.id AND NOT EXISTS (SELECT 1
        FROM kith_campaigns k WHERE k.id = live_tables.id AND k.kith_campaign_id IS NOT NULL)
      AND trim(coalesce(json_extract(new.body, '$.name'), '')) NOT IN ('', trim(name));
END;

CREATE TRIGGER IF NOT EXISTS campaigns_named
AFTER INSERT ON campaigns
WHEN new.deleted_at IS NULL AND json_valid(new.body)
BEGIN
  UPDATE live_tables SET
      name_taken_at = iif(trim(name) = '', cast(unixepoch('subsec') * 1000 AS integer), name_taken_at),
      name = trim(substr(trim(json_extract(new.body, '$.name')), 1, 80))
    WHERE owner_id = new.account_id AND campaign_id = new.id AND NOT EXISTS (SELECT 1
        FROM kith_campaigns k WHERE k.id = live_tables.id AND k.kith_campaign_id IS NOT NULL)
      AND trim(coalesce(json_extract(new.body, '$.name'), '')) NOT IN ('', trim(name));
END;

drop trigger if exists live_tables_handed_on;
CREATE TRIGGER IF NOT EXISTS live_tables_handed_on
AFTER UPDATE OF owner_id ON live_tables
WHEN new.owner_id <> old.owner_id
BEGIN
  INSERT INTO campaigns (account_id, id, body, updated_at, deleted_at)
    SELECT new.owner_id, c.id, c.body, c.updated_at, NULL FROM campaigns c
      WHERE c.account_id = old.owner_id AND c.id = new.campaign_id AND c.deleted_at IS NULL
    ON CONFLICT (account_id, id) DO UPDATE SET body = excluded.body,
      updated_at = max(excluded.updated_at, campaigns.updated_at), deleted_at = NULL;
  UPDATE saved_versions SET account_id = new.owner_id
    WHERE account_id = old.owner_id AND kind = 'campaign' AND item_id = new.campaign_id;
  INSERT INTO campaigns (account_id, id, body, updated_at, deleted_at)
    SELECT old.owner_id, new.campaign_id, '', unixepoch() * 1000, unixepoch() * 1000 WHERE true
    ON CONFLICT (account_id, id) DO UPDATE SET body = '', updated_at = excluded.updated_at,
      deleted_at = excluded.deleted_at;
  UPDATE discord_channels SET account_id = new.owner_id
    WHERE account_id = old.owner_id AND campaign_id = new.campaign_id;
  UPDATE OR REPLACE channels_let_go SET account_id = new.owner_id
    WHERE account_id = old.owner_id AND campaign_id = new.campaign_id;
  DELETE FROM kith_starts WHERE account_id = old.owner_id AND site_campaign_id = new.campaign_id;
  DELETE FROM table_seats WHERE table_id = new.id AND account_id = new.owner_id;
END;
