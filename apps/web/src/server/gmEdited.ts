/**
 * Which of a player's characters their GM edited lately, for the count in the header
 * (`<st-waiting>`, `components/SignIn.astro`): the kit's `gmEdited`, with each one's name and sheet.
 * One in no campaign has no GM, and its sheet says nothing of them. Whether an edit was seen is the browser's to say (`lib/gmEditsSeen.ts`).
 */
import { gmEdited } from 'kithtown/saving/d1'
import type { SavedSql } from './db'

export async function editedCharacters(sql: SavedSql, accountId: string) {
  const at = new Map(
    (await gmEdited(sql.d1, accountId))
      .filter(edit => edit.list === 'characters')
      .map(edit => [edit.id, edit.at])
  )
  if (at.size === 0) return []
  const rows = await sql.all<{ id: string; name: string | null }>(
    `select id, json_extract(body, '$.name') as name from characters
     where account_id = ? and deleted_at is null and json_extract(body, '$.campaign') is not null
       and id in (select value from json_each(?))`,
    accountId,
    JSON.stringify([...at.keys()])
  )
  return rows
    .map(({ id, name }) => ({
      id,
      name: name?.trim() || 'your character',
      at: at.get(id) ?? 0,
      href: `/build/c/${id}/`
    }))
    .sort((a, b) => b.at - a.at)
}
