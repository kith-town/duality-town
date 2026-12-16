import { describe, expect, test } from 'bun:test'
import { markActivity, serveRoot } from '../activity'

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
