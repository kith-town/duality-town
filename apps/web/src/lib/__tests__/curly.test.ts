import { expect, test } from 'bun:test'
import { curly } from '../curly'

test('straight marks are set as print has them', () => {
  expect(curly(`The "Hope" die isn't lost ("really")`)).toBe('The “Hope” die isn’t lost (“really”)')
  expect(curly("the players' 'own' page, since '90s")).toBe('the players’ ‘own’ page, since ’90s')
})
