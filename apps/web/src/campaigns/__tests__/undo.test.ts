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

test('an offer says when it can’t be taken back any more', () => {
  const gone: string[] = []
  offerUndo('Deleted Wren', () => {}, { gone: () => gone.push('Wren') })
  expect(gone).toEqual([])
  offerUndo('Deleted Pell', () => {}, { gone: () => gone.push('Pell') })
  expect(gone).toEqual(['Wren'])
  dropUndo()
  expect(gone).toEqual(['Wren', 'Pell'])
})
