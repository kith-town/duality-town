import { describe, expect, test } from 'bun:test'
import { COLLECTIONS } from 'daggerheart-reference'
import { SECTIONS } from '../collections'

describe('SECTIONS', () => {
  test('names every reference collection but rules exactly once', () => {
    expect(SECTIONS.map((s): string => s.collection).sort()).toEqual(
      Object.keys(COLLECTIONS)
        .filter((c) => c !== 'rules')
        .sort(),
    )
  })
})
