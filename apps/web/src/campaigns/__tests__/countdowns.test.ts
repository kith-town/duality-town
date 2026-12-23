import { expect, test } from 'bun:test'
import { changed } from '../Countdowns'
import { newCountdown } from '../campaign'
import { tick, untick } from '../encounter'

const cd = (id: string, value: number) => ({ ...newCountdown(id, 6, 'standard'), id, value })

test('changing one leaves the others alone, and a tick can be put back', () => {
  const list = [cd('a', 4), cd('b', 1)]
  const down = changed(list, 'b', tick)
  expect(down.map(c => c.value)).toEqual([4, 0])
  expect(changed(down, 'b', untick)).toEqual(list)
})
