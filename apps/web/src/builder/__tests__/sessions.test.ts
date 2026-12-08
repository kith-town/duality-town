import { describe, expect, test } from 'bun:test'
import { type Character, derive, newCharacter } from '../character'
import type { Ally } from '../party'
import { catchSession, luckbringers, newSession } from '../sessions'

const pc = (id: string, patch: Partial<Character> = {}, play: Partial<Character['play']> = {}) => {
  const c = newCharacter(id)
  return { ...c, name: id, ...patch, play: { ...c.play, ...play } }
}
const ally = (c: Character): Ally => ({ account: c.id, player: c.id, online: true, c, sheet: '' })

describe('a new session', () => {
  const halfling = pc('Bram', { ancestry: 'halfling' })

  test('brings back once-per-session uses and a Hope per Luckbringer, own included', () => {
    const me = pc('Ash', { ancestry: 'halfling' }, { hope: 2, used: ['session:x#0', 'rest:y#0'] })
    expect(luckbringers(me, derive(me), [ally(halfling)])).toEqual(['Ash', 'Bram'])
    expect(newSession(me, derive(me), [ally(halfling)])).toEqual({ used: ['rest:y#0'], hope: 4 })
  })

  test("the GM's session: caught once; the first sight of a table only remembers it", () => {
    const me = pc('Ash', {}, { hope: 1, used: ['session:x#0'] })
    const seen = catchSession(me, derive(me), 't1', 3, [ally(halfling)])
    expect(seen?.play.sessions).toEqual({ t1: 3 })
    expect(seen?.play.used).toEqual(['session:x#0'])
    if (!seen) throw new Error('expected a change')
    expect(catchSession(seen, derive(seen), 't1', 3, [])).toBeNull()
    const next = catchSession(seen, derive(seen), 't1', 4, [ally(halfling)])
    expect(next?.play).toMatchObject({ used: [], hope: 2, sessions: { t1: 4 } })
  })
})
