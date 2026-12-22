import { expect, test } from 'bun:test'
import { nearest, stepped } from '../CampaignTop'
import { newCountdown } from '../campaign'

const cd = (id: string, value: number) => ({ ...newCountdown(id, 6, 'standard'), id, value })

test('the nearest countdown is the one with least left, never one that has run out', () => {
  expect(nearest([])).toBeUndefined()
  expect(nearest([cd('done', 0)])).toBeUndefined()
  expect(nearest([cd('far', 5), cd('done', 0), cd('near', 2)])?.id).toBe('near')
  expect(nearest([cd('first', 3), cd('second', 3)])?.id).toBe('first')
})

test('stepping one leaves the others alone, and a step can be put back', () => {
  const list = [cd('a', 4), cd('b', 1)]
  const down = stepped(list, 'b', -1)
  expect(down.map(c => c.value)).toEqual([4, 0])
  expect(stepped(down, 'b', 1)).toEqual(list)
})
