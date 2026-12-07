import { describe, expect, test } from 'bun:test'
import { COLLECTIONS } from 'daggerheart-reference'
import { COLLECTION_ORDER, diffUrl, fieldLabel, formatDate, plain } from '../changelog'

describe('changelog', () => {
  test('diff pages are named by their two SRD versions', () => {
    expect(diffUrl('2.0', '2.1')).toBe('/changelog/2.0-to-2.1/')
  })

  test('dates read as calendar dates', () => {
    expect(formatDate('2025-09-09')).toBe('Sep 9, 2025')
  })

  test('diff paths read as field names', () => {
    expect(fieldLabel('features[Rampage].text')).toBe('Rampage')
    expect(fieldLabel('damage.dice')).toBe('Damage › Dice')
    expect(fieldLabel('recallCost')).toBe('Recall cost')
  })

  test('diffs show rules text without Markdown emphasis', () => {
    expect(plain('you can **mark a Stress** to be *Hidden*')).toBe(
      'you can mark a Stress to be Hidden',
    )
  })

  test('every collection has a place in the changelog order', () => {
    expect([...COLLECTION_ORDER].sort() as string[]).toEqual(Object.keys(COLLECTIONS).sort())
  })
})
