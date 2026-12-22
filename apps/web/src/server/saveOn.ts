/**
 * Saving a character or campaign over the copy it was edited from
 * (`src/lib/savedOn.ts`), so a second device with an old copy never replaces
 * newer work.
 */
import { json } from './auth/index'
import type { Sql } from './db'

type Saved = { updatedAt: number }

/**
 * Writes `body` over the row that still has `on` as its `updated_at`, or
 * answers 412 with the account's copy. The body kept is always newer than the
 * one it replaces, whatever the device's clock says.
 */
export async function saveOn<T extends Saved>(
  sql: Sql,
  table: 'campaigns' | 'characters',
  row: { accountId: string; id: string; on: number },
  body: T
): Promise<{ kept: T } | { answer: Response }> {
  const kept = { ...body, updatedAt: Math.max(body.updatedAt, row.on + 1) }
  // One statement checks and writes: two devices often save in the same moment.
  const landed = await sql.first<{ id: string }>(
    `update ${table} set body = ?, updated_at = ?
     where account_id = ? and id = ? and deleted_at is null and updated_at = ? returning id`,
    JSON.stringify(kept),
    kept.updatedAt,
    row.accountId,
    row.id,
    row.on
  )
  if (landed) return { kept }
  const now = await sql.first<{ body: string; deleted_at: number | null }>(
    `select body, deleted_at from ${table} where account_id = ? and id = ?`,
    row.accountId,
    row.id
  )
  if (!now || now.deleted_at !== null) return { answer: json({ errorMessage: 'Deleted' }, 410) }
  return { answer: json(JSON.parse(now.body), 412) }
}
