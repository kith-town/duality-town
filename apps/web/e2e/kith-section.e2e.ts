import { expect, type Page, test } from '@playwright/test'
import { sitAtTable } from './_seat'

/** A campaign's Kith.town tab: what is on it, and how it keeps up. */

/** The campaign as Kith.town has it, with nothing scheduled. */
const onKith = () => ({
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
})
const KITH_READ = /\/api\/tables\/e2e\/kith\/(\?again)?$/

async function sitAtLinkedTable(page: Page) {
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
}
const campaignTab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Campaign' }).getByRole('link', { name })

test('a session added on Kith.town shows on a page already open', async ({ page }) => {
  await sitAtLinkedTable(page)
  const now = Math.floor(Date.now() / 1000)
  const table = onKith()
  let away = false
  let hidden = false
  let reads = 0
  await page.route(KITH_READ, route => {
    reads++
    return route.fulfill({
      json: hidden ? { table: null, hidden } : away ? { table: null, why: 'away' } : { table }
    })
  })
  /** The reader leaves the tab and comes back. */
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.goto('/campaigns/t/e2e/')
  const tab = campaignTab(page, 'Kith.town')
  const card = page.locator('st-campaign-card')
  await expect(card).toHaveCount(0)
  await tab.click()
  await expect(page).toHaveURL(/\/campaigns\/t\/e2e\/kith\/$/)
  await expect(card).toContainText('Nothing scheduled yet')
  await expect(tab).toHaveAccessibleName('Kith.town')

  table.next = {
    sessionId: 's0',
    title: 'The Witherwild — Session 0',
    campaignName: 'The Witherwild',
    startsAt: now - 60,
    endsAt: now + 7200,
    state: 'SCHEDULED',
    canAnswer: true,
    myIntent: null,
    tally: { in: 3, maybe: 0, out: 0, noReply: 2 }
  }
  // Until it is answered the tab says so, whichever one is open.
  await comeBack()
  await expect(tab).toHaveAccessibleName(/wants your answer/)

  table.next = {
    ...(table.next as object),
    canAnswer: false,
    myIntent: 'in',
    tally: { in: 4, maybe: 0, out: 0, noReply: 1 }
  }
  await comeBack()
  await expect(tab).toHaveAccessibleName('Kith.town')
  await expect(card).toContainText('On now')
  await expect(card).toContainText('Session 0 · 4 in')

  // Kith.town away for a moment takes nothing off the page.
  away = true
  const before = reads
  await comeBack()
  await expect.poll(() => reads).toBeGreaterThan(before)
  await expect(card).toContainText('On now')

  // Hidden by its GM, the tab goes with it; then shown again.
  away = false
  hidden = true
  await comeBack()
  await expect(card).toHaveCount(0)
  await expect(tab).toHaveCount(0)
  hidden = false
  await comeBack()
  await expect(tab).toBeVisible()
  await expect(card).toContainText('On now')
})

test('a Kith.town tab that could not be read is read again on coming back to it', async ({
  page
}) => {
  await sitAtLinkedTable(page)
  let up = false
  await page.route(KITH_READ, route =>
    up ? route.fulfill({ json: { table: onKith() } }) : route.fulfill({ status: 502, json: {} })
  )
  await page.goto('/campaigns/t/e2e/kith/')
  await expect(page.getByRole('alert')).toContainText('The campaign here still works.')
  up = true
  await campaignTab(page, 'Overview').click()
  await campaignTab(page, 'Kith.town').click()
  await expect(page.locator('st-campaign-card')).toContainText('Nothing scheduled yet')
})
