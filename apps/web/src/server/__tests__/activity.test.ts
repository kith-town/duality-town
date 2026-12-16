import { describe, expect, test } from 'bun:test'
import { activityOrigin } from 'kithtown/worker/auth'
import { ACTIVITY_MAPPINGS } from '../../campaigns/activity/mappings'
import { markActivity, serveRoot } from '../activity'
import { sameOrigin } from '../auth/index'

const PAGES: Record<string, string> = {
  '/': '<!doctype html><html lang="en"><body>home</body></html>',
  '/campaigns/': '<!doctype html><html lang="en"><body>campaigns</body></html>',
}

const assets = {
  async fetch(request: Request): Promise<Response> {
    const body = PAGES[new URL(request.url).pathname]
    return body === undefined
      ? new Response('missing', { status: 404 })
      : new Response(body, { headers: { 'content-type': 'text/html' } })
  },
}

describe('the root, for the Discord Activity', () => {
  test("Discord's launch gets the Campaigns page, marked as the Activity's", async () => {
    const res = await serveRoot(
      new Request('https://duality.town/?frame_id=f&instance_id=i'),
      assets,
    )
    const html = await res.text()
    expect(html).toContain('campaigns')
    expect(html).toContain('<html data-activity lang="en">')
  })

  test('every other visit gets the home page, unmarked', async () => {
    const res = await serveRoot(new Request('https://duality.town/'), assets)
    const html = await res.text()
    expect(html).toContain('home')
    expect(html).not.toContain('data-activity')
  })

  test('marks only the html element', () => {
    expect(markActivity('<html><head></head></html>')).toBe(
      '<html data-activity><head></head></html>',
    )
  })
})

describe("the site's routes, from the Activity's frame", () => {
  const write = (origin: string) =>
    new Request('https://duality.town/api/campaigns/x/', { method: 'PUT', headers: { origin } })

  test("take the site's own pages and its Activity's frame", () => {
    expect(sameOrigin(write('https://duality.town'))).toBe(true)
    expect(sameOrigin(write(activityOrigin(ACTIVITY_MAPPINGS.clientId)))).toBe(true)
  })

  test("refuse any other site, another Activity's frame included", () => {
    expect(sameOrigin(write('https://evil.example'))).toBe(false)
    expect(sameOrigin(write('https://123456789012345678.discordsays.com'))).toBe(false)
  })
})
