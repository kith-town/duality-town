import { expect, test } from '@playwright/test'
import { sitAtTable } from './_seat'

/** A campaign's page stays open while its schedule changes on Kith.town: the section keeps up. */
test('a session added on Kith.town shows on a page already open', async ({ page }) => {
  await sitAtTable(page, null)
  await page.route('**/api/tables/', route =>
    route.fulfill({
      json: {
        tables: [
          { id: 'e2e', name: 'W', role: 'player', gmName: 'Marlowe', kithCampaignId: 'the-wild' }
        ]
      }
    })
  )
  const now = Math.floor(Date.now() / 1000)
  const table = {
    campaignId: 'the-wild',
    name: 'The Witherwild',
    url: 'https://kith.town/table/campaign/the-wild',
    member: true,
    runs: false,
    gm: false,
    next: null as unknown,
    calledOff: [],
    upcoming: [],
    channel: null,
    recent: []
  }
  let away = false
  let hidden = false
  let reads = 0
  await page.route(/\/api\/tables\/e2e\/kith\/(\?again)?$/, route => {
    reads++
    return route.fulfill({
      json: hidden ? { table: null, hidden } : away ? { table: null, why: 'away' } : { table }
    })
  })
  /** The reader leaves the tab and comes back. */
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.goto('/campaigns/t/e2e/')
  const card = page.locator('st-campaign-card')
  await expect(card).toContainText('Nothing scheduled yet')

  table.next = {
    sessionId: 's0',
    title: 'The Witherwild — Session 0',
    campaignName: 'The Witherwild',
    startsAt: now - 60,
    endsAt: now + 7200,
    state: 'SCHEDULED',
    canAnswer: false,
    myIntent: 'in',
    tally: { in: 4, maybe: 0, out: 0, noReply: 1 }
  }
  await comeBack()
  await expect(card).toContainText('On now')
  await expect(card).toContainText('Session 0 · 4 in')

  // Kith.town away for a moment takes nothing off the page.
  away = true
  const before = reads
  await comeBack()
  await expect.poll(() => reads).toBeGreaterThan(before)
  await expect(card).toContainText('On now')

  // Hidden by its GM, then shown again.
  away = false
  hidden = true
  await comeBack()
  await expect(card).toHaveCount(0)
  hidden = false
  await comeBack()
  await expect(card).toContainText('On now')
})
