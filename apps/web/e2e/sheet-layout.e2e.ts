import { expect, type Page, test } from '@playwright/test'
import { openSheet as openSaved } from './_sheet'
import { buildBard } from './_wizard'

/**
 * The sheet on the kit's shared layout: the name band with Sheet, Story and
 * Log to its right, the traits row and the vitals row, then everything on the
 * Sheet page at once: the left column (Hope feature, Experience, conditions,
 * class feature, features), the cards (loadout and vault, no sub-tabs) and the
 * gear (weapons, armor, inventory, then gold beside it).
 * Story and Log are pages of their own, with real addresses.
 */

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox()
  if (!b) throw new Error(`${selector} is not on the page`)
  return b
}

/** Where it is once it stops moving: the same place, and the same scroll, for half a second. */
async function settledBox(page: Page, selector: string) {
  await page.evaluate(() => document.fonts.ready)
  let last = await box(page, selector)
  let still = 0
  await expect
    .poll(
      async () => {
        const now = await box(page, selector)
        still = JSON.stringify(now) === JSON.stringify(last) ? still + 1 : 0
        last = now
        return still
      },
      { intervals: [100] }
    )
    .toBeGreaterThanOrEqual(5)
  return last
}

async function openSheet(page: Page) {
  await buildBard(page)
  await page.locator('.wz-top').getByRole('link', { name: /sheet/i }).click()
  await expect(page.locator('st-sheet.sheet')).toBeVisible()
}

test('a wide screen shows every column of the Sheet page side by side', async ({
  page,
  isMobile
}) => {
  test.skip(isMobile, 'columns side by side need a wide screen')
  await openSheet(page)
  const state = await box(page, '.scol-state')
  const cards = await box(page, '.scol-cards')
  const gear = await box(page, '.scol-gear')
  expect(state.x + state.width).toBeLessThanOrEqual(cards.x)
  expect(cards.x + cards.width).toBeLessThanOrEqual(gear.x)
  // No sub-tabs: features, loadout and vault are all on the page.
  await expect(page.getByRole('tab')).toHaveCount(0)
  await expect(page.locator('#pane-features')).toBeVisible()
  await expect(page.locator('#deck-loadout')).toBeVisible()
  await expect(page.locator('#deck-vault')).toBeVisible()
  await expect(
    page.locator('.scol-state').getByRole('heading', { name: /Class Feature/ })
  ).toBeVisible()
  // Gold is with what you carry: in the gear column, right after the inventory.
  await expect(page.locator('.scol-gear .gold')).toBeVisible()
  await expect(page.locator('.scol-state .gold')).toHaveCount(0)
  const inventory = await box(page, '.scol-gear .inv')
  const gold = await box(page, '.scol-gear .gold')
  expect(gold.y).toBeGreaterThan(inventory.y)

  // Folding a domain card leaves the left column's last card where it was.
  const last = '.scol-state .pcard >> nth=-1'
  const before = await settledBox(page, last)
  await page.locator('#deck-loadout .pcard-fold').first().click()
  expect(await box(page, last)).toEqual(before)
})

const seated = { class: 'warrior', primary: 'longsword', armor: 'unarmored', name: 'Bram' }

test('the weapons stay beside the cards when the side panel shows', async ({ page, isMobile }) => {
  test.skip(isMobile, 'columns side by side need a wide screen')
  // A scar brings up the panel at the right.
  await openSaved(page, { ...seated, play: { scars: ['Grey River'] } })
  await expect(page.locator('.sheet-rail')).toBeVisible()
  const state = await box(page, '.scol-state')
  const cards = await box(page, '.scol-cards')
  const gear = await box(page, '.scol-gear')
  expect(gear.y).toBe(state.y)
  expect(gear.x).toBeGreaterThan(cards.x)
  expect(cards.x).toBeGreaterThan(state.x)
})

test('a narrower screen puts the weapons right under the stat rows', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 768, height: 1024 })
  await openSaved(page, seated)
  const state = await box(page, '.scol-state')
  const cards = await box(page, '.scol-cards')
  const gear = await box(page, '.scol-gear')
  expect(gear.y).toBeLessThanOrEqual(state.y)
  expect(gear.y + gear.height).toBeLessThanOrEqual(cards.y)
})

test('the Undo message never covers the dice tray', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 760, height: 900 })
  await openSaved(page, seated)
  await page.getByRole('button', { name: 'Roll Longsword attack' }).click()
  await page
    .locator('.hope-sec')
    .getByRole('button', { name: 'Hope 3' })
    .evaluate(b => (b as HTMLElement).click())
  await expect(page.locator('.undo-toast')).toContainText('Hope')
  const toast = await box(page, '.undo-toast')
  const last = await box(page, '.dice-credit')
  const tray = await box(page, '.dice')
  // Beside the tray, or in the empty strip under its last line.
  expect(toast.y >= last.y + last.height || toast.x + toast.width <= tray.x).toBe(true)
})

test('Story and Log are pages of their own, right of the name', async ({ page }) => {
  await openSheet(page)
  const pages = page.getByRole('navigation', { name: 'Sheet pages' })
  await expect(pages.getByRole('link', { name: 'Sheet' })).toHaveAttribute('aria-current', 'page')
  await pages.getByRole('link', { name: 'Story' }).click()
  await expect(page).toHaveURL(/\/build\/c\/[^/]+\/story\/$/)
  await expect(page.getByRole('textbox', { name: 'Notes' })).toBeVisible()
  await expect(page.locator('#deck-loadout')).toBeHidden()
  await pages.getByRole('link', { name: 'Log' }).click()
  await expect(page).toHaveURL(/\/build\/c\/[^/]+\/log\/$/)
  await expect(page.getByRole('heading', { name: 'Level-ups' })).toBeVisible()
  await pages.getByRole('link', { name: 'Sheet' }).click()
  await expect(page.locator('#deck-loadout')).toBeVisible()
})

test('every roll button says Roll and its tooltip names the dice', async ({ page }) => {
  await openSheet(page)
  const roll = page.locator('.traits').getByRole('button', { name: /^Roll/ }).first()
  await expect(roll).toHaveText('Roll')
  await expect(roll).toHaveAttribute('title', /2d12/)
})
