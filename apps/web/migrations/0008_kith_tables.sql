-- A live table linked to a table run on Kith (docs/adr/006-kith-managed-tables.md):
-- the Kith campaign's id, or null. Kith keeps that table's schedule and answers;
-- this table keeps its own seats and plays on without Kith.
alter table live_tables add column kith_campaign_id text;
