/**
 * Campaigns that come and go with Kith.town (docs/adr/006-kith-managed-tables.md).
 * Deleting a Kith.town account hides the campaigns only that person runs, there
 * and here, until they sign in to Kith.town again: a copy says so (`./kithTables.ts`).
 */

import { notAwaySql } from 'kithtown/kith/worker'

/** SQL: the live table `t` (its alias) is not hidden with its Kith.town campaign. */
export const notAway = (t: string): string => notAwaySql(`${t}.id`)
