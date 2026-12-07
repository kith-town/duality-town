import { describe, expect, test } from 'bun:test'
import { findTerms } from '../terms'

describe('look up in a message', () => {
  test('finds capitalised SRD names in the order the message names them', () => {
    const names = findTerms('My Bard swings a Broadsword at the Acid Burrower').map((e) => e.name)
    expect(names).toEqual(['Bard', 'Broadsword', 'Acid Burrower'])
  })

  test('ignores lower-case words and parts of words', () => {
    expect(findTerms('a bard and a broadsword')).toEqual([])
    expect(findTerms('Bards')).toEqual([])
  })
})
