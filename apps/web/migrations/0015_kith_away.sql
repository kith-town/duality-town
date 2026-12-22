-- Kith.town campaigns hidden there because whoever runs them deleted their
-- Kith.town account (KithSite.shown): every live table linked to one is left out
-- of this site for everybody until Kith.town says it shows again. Nothing else
-- changes, so a campaign comes back as it was. Kept by Kith's id alone, so one
-- linked after Kith said so is hidden too.
create table if not exists kith_away (
  kith_campaign_id text primary key,
  away_at integer not null
);
