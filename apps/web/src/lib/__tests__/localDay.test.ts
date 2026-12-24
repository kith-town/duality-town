import { expect, it } from 'bun:test'
import { localDay } from '../localDay'

// 8:30 PM on the 24th in New York is the 25th in UTC.
it('is the day where the reader is, late in the evening too', () => {
  const was = process.env.TZ
  process.env.TZ = 'America/New_York'
  try {
    expect(localDay(new Date('2026-12-25T01:30:00Z'))).toBe('2026-12-24')
  } finally {
    if (was === undefined) delete process.env.TZ
    else process.env.TZ = was
  }
})
