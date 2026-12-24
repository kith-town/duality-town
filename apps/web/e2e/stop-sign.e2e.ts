import { expect, type Locator, type Page, test } from '@playwright/test'
import { sitAtTable } from './_seat'
import { marks } from './_sheet'
import { buildBard } from './_wizard'

/**
 * The X-Card, the kit's stop sign by this site's name: the red button at the lower left of every page of a campaign,
 * and of each sheet in it: in the window's corner, or on a phone in the bar at its foot, which rests over the footer. It asks once, then the pause is on the page.
 */

const sign = (page: Page) => page.getByRole('button', { name: 'X-Card' })

test('its question stays up as the campaign opens under it', async ({ page }) => {
  const table = await sitAtTable(page, null)
  let answer = () => {}
  const late = new Promise<void>(done => {
    answer = done
  })
  await page.routeWebSocket('**/api/tables/e2e/socket/', ws => {
    void late.then(() => ws.send(JSON.stringify(table)))
  })
  await page.goto('/campaigns/t/e2e/')
  await expect(page.getByText('Opening the campaign…')).toBeVisible()
  await sign(page).click()
  const yes = page.getByRole('button', { name: 'Yes, stop the game' })
  await expect(yes).toBeVisible()
  answer()
  await expect(page.getByRole('heading', { name: 'The Witherwild' })).toBeVisible()
  await expect(yes).toBeVisible()
})

test('the X-Card floats on the campaign and on a sheet in it, over nothing', async ({
  page,
  isMobile
}) => {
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

  const hp = marks(page, 'Hit Points')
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

  // At the page's end it is in the corner still, clear of the footer's words; a phone's bar stops
  // where the footer starts.
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  const still = await box(sign(page))
  const foot = await box(page.locator('st-footer.site-footer'))
  if (isMobile) expect(still.y + still.height).toBeLessThanOrEqual(foot.y)
  else {
    expect(still.y).toBe(red.y)
    const words = await box(page.locator('st-footer.site-footer a').first())
    expect(still.x + still.width).toBeLessThanOrEqual(words.x)
  }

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
