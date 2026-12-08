import { describe, expect, test } from 'bun:test'
import { downtimeFear } from '../campaign'

describe('Fear from downtime (SRD pp.52, 184)', () => {
  test('a short rest is 1d4', () => expect(downtimeFear('short', 4)).toBe('1d4'))
  test('a long rest is 1d4 + the number of PCs', () =>
    expect(downtimeFear('long', 4)).toBe('1d4+4'))
  test('extended downtime is 1d6 per PC', () => expect(downtimeFear('extended', 3)).toBe('3d6'))
  test('with no PCs yet it counts one', () => expect(downtimeFear('long', 0)).toBe('1d4+1'))
})
