import { describe, expect, test } from 'bun:test'
import { entries } from '../reference'
import { findTerms, MAX_WORDS } from '../terms'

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

describe('every SRD name', () => {
  test('is found in a message of its own, punctuation and all', () => {
    const missed = entries()
      .filter((e) => e.name.length >= 4 && e.collection !== 'rules')
      .filter((e) => !findTerms(`I think the ${e.name} is here`).some((f) => f.name === e.name))
      .map((e) => e.name)
    expect(missed).toEqual([])
  })

  test('has no more words than the finder tries', () => {
    const long = entries().filter((e) => e.name.split(/\s+/).length > MAX_WORDS)
    expect(long.map((e) => e.name)).toEqual([])
  })

  test('at each word, the longest name starting there wins', () => {
    expect(findTerms('Manifest Wall of Hunger').map((e) => e.name)).toEqual(['Manifest Wall'])
  })
})
