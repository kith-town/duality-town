/** A table room's own storage (`./room.ts`). */

import type { StopState } from 'kithtown/kith/worker'
import type { Countdown } from '../../campaigns/encounter'
import type { Rules } from '../../campaigns/rulesets'
import type { LevelUp } from '../../table/levelUp'
import type { Person } from './api'
import type { Sitting } from './sitting'

/** What the room keeps in its `meta` table, by key. */
export type Meta = {
  id: string
  name: string
  fear: number
  countdowns: Countdown[]
  rules: Rules
  gm: Person
  /** The number of the copy Kith.town keeps it by (`keep`); none for a campaign of its GM's own. */
  kept: number
  /** Sessions the GM has started at this table. */
  session: number
  /** When the last of them started. */
  sessionAt: number
  /** The play after each, until Kith.town has heard of it (`./sitting.ts`). */
  sittings: Sitting[]
  /** The level each character is to reach, since the GM leveled up the party; null for none. */
  levelUp: LevelUp | null
  /** The highest `triggered` posted to Discord per countdown id (`takeMoments`), so none posts twice. */
  posted: Record<string, number>
  /** The players their GM marked as out, by account, and when: each for `OUT_MS`. */
  out: Record<string, number>
  /** The stop sign: a copy of Kith.town's, for a campaign linked there (`../stop.ts`). */
  stopSign: StopState
  /** The site's own bot's last stop sign post: when, and whether it went up, and for which pause (its `at`); then Kith.town's. */
  stopPost: { at: number; up: boolean; pause: number } | null
  stopKith: { up: boolean; pause: number }
}

/** How long "Out today" lasts. */
export const OUT_MS = 12 * 60 * 60_000

/** Each entry runs once, in order; the room's schema version is how many have run. */
// `suggestions` and `answers` are from when a GM could only suggest a change to a player's sheet:
// nothing writes them since January 2027.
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
   );`,
  // Who rolled, and whose seat the roll was for.
  `alter table rolls add column account_id text;
   alter table rolls add column seat text;`
]
