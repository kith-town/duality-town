import { describe, expect, it } from 'bun:test'
import { invitePage } from '../invitePage'

/** Older invite links (`src/server/invitePage.ts`) go on to the join screen's own address. */

const ORIGIN = 'https://duality.town'
const INVITE = 'Gfd3TAI2bGKWeKXNVb34D3Ui'
const get = (path: string, method = 'GET') =>
  invitePage(new Request(`${ORIGIN}${path}`, { method }))

describe('an old invite link', () => {
  it('is sent on, for good, to the join screen', () => {
    const res = get(`/join/${INVITE}/`)
    expect(res?.status).toBe(301)
    expect(res?.headers.get('location')).toBe(`${ORIGIN}/campaigns/join/${INVITE}/`)
  })

  it('answers only its own paths and reads', () => {
    expect(get('/join/short/')).toBeNull()
    expect(get('/campaigns/')).toBeNull()
    expect(get(`/join/${INVITE}/`, 'POST')).toBeNull()
  })
})
