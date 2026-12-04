import { describe, expect, test } from 'bun:test'
import { all, COLLECTIONS, type CollectionName } from '../index'

describe('daggerheart-reference', () => {
  for (const name of Object.keys(COLLECTIONS) as CollectionName[]) {
    test(`${name} parses against its schema`, () => {
      expect(() => all(name)).not.toThrow()
    })
  }
})
