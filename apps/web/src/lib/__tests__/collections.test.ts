import { describe, expect, test } from 'bun:test'
import { COLLECTIONS } from 'daggerheart-reference'
import { SECTIONS } from '../collections'

describe('SECTIONS', () => {
  test('names every reference collection exactly once', () => {
    expect(SECTIONS.map((s): string => s.collection).sort()).toEqual(
      Object.keys(COLLECTIONS).sort(),
    )
  })
})
