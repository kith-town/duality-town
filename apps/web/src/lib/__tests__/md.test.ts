import { describe, expect, test } from 'bun:test'
import { anchor, md } from '../md'

describe('anchor', () => {
  test('the raw heading and its rendered HTML give the same anchor', () => {
    for (const raw of [
      'Hit Points & Damage Thresholds',
      'An Adversary’s Experience',
      "The GM's Turn",
    ]) {
      const id = md(`### ${raw}`).match(/id="([^"]+)"/)?.[1]
      expect(id).toBe(anchor(raw))
    }
  })

  test('an ampersand is a word break, not a word', () => {
    expect(anchor('Hope &amp; Fear')).toBe('hope-fear')
    expect(anchor('Hope & Fear')).toBe('hope-fear')
  })
})
