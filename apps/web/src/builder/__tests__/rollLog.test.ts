import { expect, test } from 'bun:test'
import { inSession, withTables } from '../rollLog'

test('a roll is of this session until one starts, on the sheet or at the table', () => {
  expect(inSession({}, {})).toBe(true)
  expect(inSession({}, { own: 1 })).toBe(false)
  expect(inSession({ t1: 3 }, { t1: 3 })).toBe(true)
  expect(inSession({ t1: 3 }, { t1: 4 })).toBe(false)
  // Joining a table that has met before starts no session.
  expect(inSession({}, { t1: 5 })).toBe(true)
  // Undone: the count went back.
  expect(inSession({ own: 1 }, {})).toBe(true)
})

test('a table joined after a roll ends its session when the next one starts', () => {
  const [roll] = withTables([{ sessions: {} }], { own: 1, t1: 5 })
  expect(roll?.sessions).toEqual({ t1: 5 })
  expect(inSession(roll?.sessions, { t1: 6 })).toBe(false)
  const log = [{ sessions: { t1: 5 } }]
  expect(withTables(log, { t1: 6 })).toBe(log)
})
