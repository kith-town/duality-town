import { expect, type Locator, type Page, test } from '@playwright/test'
import { sitAtTable } from './_seat'
import { buildBard } from './_wizard'

/**
 * The X Card, the kit's stop sign by this site's name: the red button at the lower left of every page of a campaign,
 * and of each sheet in it. It asks once, then the pause is on the page.
 */

const sign = (page: Page) => page.getByRole('button', { name: 'X Card' })

test('the X Card floats on the campaign and on a sheet in it, over nothing', async ({ page }) => {
  await buildBard(page)
  const sheet = new URL(page.url()).pathname.replace(/(\/c\/[^/]+\/).*/, '$1')
  // Under `astro dev` its toolbar covers the foot of the page.
  await page.addInitScript(() =>
    addEventListener('DOMContentLoaded', () =>
      document.head.insertAdjacentHTML(
        'beforeend',
        '<style>astro-dev-toolbar { display: none }</style>'
      )
    )
  )
  await page.goto(sheet)
  await expect(page.locator('.fabs')).toBeVisible()
  // A character in no campaign has nobody to stop.
  await expect(sign(page)).toHaveCount(0)

  const table = await sitAtTable(page, null)
  await page.goto(sheet)
  await page.getByRole('button', { name: /^Play .* there$/ }).click()
  await expect(sign(page)).toBeVisible()

  const hp = page.locator('.vitals-row').getByRole('group', { name: /^Hit Points: / })
  await hp.getByRole('button', { name: 'Hit Points 2' }).click()
  const toast = page.locator('.undo-toast:not(.empty)')
  await expect(toast).toContainText('Marked 2 Hit Points')
  const box = async (at: Locator) => {
    const b = await at.boundingBox()
    if (!b) throw new Error('not on screen')
    return b
  }
  const [red, said] = [await box(sign(page)), await box(toast)]
  const apart =
    said.x >= red.x + red.width ||
    said.y + said.height <= red.y ||
    said.x + said.width <= red.x ||
    said.y >= red.y + red.height
  expect(apart).toBe(true)

  // At the page's foot, the footer's last words are clear of it.
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  const words = await box(page.locator('st-footer.site-footer').getByText(/Site updated/))
  expect(words.y + words.height).toBeLessThanOrEqual((await box(sign(page))).y)

  await page.route('**/api/tables/e2e/stop/', route =>
    route.fulfill({ json: { stop: { at: 5, posted: true, unconfirmed: false, trying: false } } })
  )
  await page.goto('/campaigns/t/e2e/')
  await sign(page).click()
  await expect(page.getByText('This pauses The Witherwild for everyone in it')).toBeVisible()
  table.stop = { at: 5, mine: true, mayLift: true }
  await page.getByRole('button', { name: 'Yes, stop the game' }).click()
  await expect(page.locator('.stop-notice')).toContainText('Discord show the pause')

  // The pause, as the room has it, is on the sheet too.
  await page.goto(sheet)
  await expect(page.getByRole('button', { name: 'Resume play' })).toBeVisible()
})
