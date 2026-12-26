/**
 * Everything the account saved here, for "Download my data"
 * (`GET /auth/export-account/`, the kit's `exportAccount`): the same tables
 * deleting the account empties (`owned.ts`), and its feedback. Table invites stay
 * out: they open a seat, and a copy of the file must never be a way in. Each
 * section is its own key, so one can move out alone (to Kith's export, say) when
 * the site stops holding it.
 */
import type { Sql } from '../db'
import { OWNED } from './owned'

/** The account's data by section (`accountId` is the sign-in's, `discordId` its Discord id). */
export async function exportSavedRows(
  sql: Sql,
  { accountId, discordId }: { accountId: string; discordId: string }
): Promise<Record<string, unknown>> {
  const sections = OWNED.flatMap(one => ('read' in one ? [one] : []))
  const [feedback, ...read] = await Promise.all([
    sql.all<{ issue: number | null }>(
      `select kind, text, page, created_at as "sentAt", issue from feedback
       where sender in (?, ?) order by created_at`,
      discordId,
      accountId
    ),
    ...sections.map(async ({ as, read, shape }) => {
      const rows = await sql.all<Record<string, unknown>>(read, accountId)
      return [as, shape ? shape(rows) : rows] as const
    })
  ])
  return {
    ...Object.fromEntries(read),
    feedback: feedback.map(({ issue, ...said }) => ({ ...said, emailed: issue !== null }))
  }
}
