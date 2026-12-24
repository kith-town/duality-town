import { describe, expect, test } from 'bun:test'
import { handle } from '../commands'
import { FEEDBACK_REFUSAL, FEEDBACK_THANKS, feedback } from '../feedback'
import { slash, testStore, textOf, USER } from './helpers'

const opt = (name: string, value: string) => ({ name, type: 3, value })

function ask(db: ReturnType<typeof testStore> | null, kind: string, note: string) {
  return handle(slash('feedback', [opt('kind', kind), opt('note', note)]), { store: db })
}

describe('/duality feedback', () => {
  test('a note waits in the database, by the sender, for the sweep', async () => {
    const db = testStore()
    const res = await ask(db, 'report', 'The sheet forgets my armor slots.')
    expect(textOf(res)).toContain(FEEDBACK_THANKS)
    const row = db.sqlite.query('select sender, source, kind, text from feedback').get()
    expect(row).toEqual({
      sender: USER.id,
      source: 'bot',
      kind: 'report',
      text: 'The sheet forgets my armor slots.'
    })
  })
  test('a short note is refused in words', async () => {
    const db = testStore()
    expect(textOf(await ask(db, 'suggestion', 'more'))).toContain(FEEDBACK_REFUSAL.short)
  })
  test('without the database it says so', async () => {
    expect(textOf(await ask(null, 'suggestion', 'A longer idea for the site'))).toContain(
      'can’t be sent'
    )
  })
  test('the email names the bot as its source, never the sender', () => {
    const mail = feedback.mailFor({ kind: 'suggestion', source: 'bot', text: 'Idea', page: null })
    expect(mail.text).toContain('/duality feedback')
    expect(JSON.stringify(mail)).not.toContain(USER.id)
  })
})
