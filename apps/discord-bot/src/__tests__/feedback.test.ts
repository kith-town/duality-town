import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { testDatabase } from 'kithtown/worker/d1/testing'
import { handle } from '../commands'
import { FEEDBACK_REFUSAL, FEEDBACK_THANKS, feedback } from '../feedback'
import { slash, textOf, USER } from './helpers'

const MIGRATIONS = join(import.meta.dir, '../../../web/migrations')
const opt = (name: string, value: string) => ({ name, type: 3, value })

function ask(db: ReturnType<typeof testDatabase> | null, kind: string, note: string) {
  return handle(slash('feedback', [opt('kind', kind), opt('note', note)]), { sql: null, db })
}

describe('/duality feedback', () => {
  test('a note waits in the database, by the sender, for the sweep', async () => {
    const db = testDatabase({ migrations: MIGRATIONS })
    const res = await ask(db, 'report', 'The sheet forgets my armor slots.')
    expect(textOf(res)).toContain(FEEDBACK_THANKS)
    const row = db.sqlite.query('select sender, source, kind, text from feedback').get()
    expect(row).toEqual({
      sender: USER.id,
      source: 'bot',
      kind: 'report',
      text: 'The sheet forgets my armor slots.',
    })
  })
  test('a short note is refused in words', async () => {
    const db = testDatabase({ migrations: MIGRATIONS })
    expect(textOf(await ask(db, 'suggestion', 'more'))).toContain(FEEDBACK_REFUSAL.short)
  })
  test('without the database it says so', async () => {
    expect(textOf(await ask(null, 'suggestion', 'A longer idea for the site'))).toContain(
      'can’t be sent',
    )
  })
  test('the issue names the bot as its source, never the sender', () => {
    const issue = feedback.issueFor({ kind: 'suggestion', source: 'bot', text: 'Idea', page: null })
    expect(issue.body).toContain('/duality feedback')
    expect(issue.body).not.toContain(USER.id)
  })
})
