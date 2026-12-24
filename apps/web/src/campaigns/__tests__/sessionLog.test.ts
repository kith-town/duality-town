import { describe, expect, it } from 'bun:test'
import type { Session } from '../campaign'
import { sessionToday, startToday } from '../sessionLog'

const today = '2026-12-24'
const s = (number: number, date: string, started?: string): Session => ({
  id: `s${number}`,
  number,
  date,
  title: '',
  notes: '',
  ...(started ? { started } : {})
})

describe('the session a GM starts', () => {
  it('is the next one, logged today', () => {
    const log = startToday([s(3, '2026-12-17')], today)
    expect(log.map(x => [x.number, x.started])).toEqual([
      [3, undefined],
      [4, today]
    ])
    expect(sessionToday(log, today)).toEqual({ number: 4, started: true, logged: true })
  })

  it('is the one logged by hand today, which has not started yet', () => {
    const log = [s(4, today)]
    expect(sessionToday(log, today)).toEqual({ number: 4, started: false, logged: true })
    expect(startToday(log, today)).toEqual([s(4, today, today)])
  })

  it('stays the same one when started again', () => {
    const log = [s(4, today, today)]
    expect(startToday(log, today)).toBe(log)
  })
})
