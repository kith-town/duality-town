import { expect, test } from 'bun:test'
import { dropUndo, offerUndo, onOffer, putBack } from '../../lib/undo'

test('a deleted item goes back to its place, once', () => {
  const [a, b, c] = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  expect(putBack([a, c], b, 1)).toEqual([a, b, c])
  expect(putBack([a, b, c], b, 1)).toEqual([a, b, c])
  // The list shrank since: at its end.
  expect(putBack([a], c, 2)).toEqual([a, c])
})

test('another toast hears of a new offer, not of one dropped', () => {
  let heard = 0
  const stop = onOffer(() => heard++)
  offerUndo('Deleted session 1', () => {})
  dropUndo()
  stop()
  offerUndo('Deleted session 2', () => {})
  dropUndo()
  expect(heard).toBe(1)
})
