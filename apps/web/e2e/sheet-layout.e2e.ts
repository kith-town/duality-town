import { expect, type Page, test } from '@playwright/test'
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

async function openSheet(page: Page) {
  await buildBard(page)
  await page.locator('.wz-top').getByRole('link', { name: /sheet/i }).click()
  await expect(page.locator('st-sheet.sheet')).toBeVisible()
}

test('a wide screen shows every column of the Sheet page side by side', async ({
  page,
  isMobile,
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
    page.locator('.scol-state').getByRole('heading', { name: /Class Feature/ }),
  ).toBeVisible()
  // Gold is with what you carry: in the gear column, right after the inventory.
  await expect(page.locator('.scol-gear .gold')).toBeVisible()
  await expect(page.locator('.scol-state .gold')).toHaveCount(0)
  const inventory = await box(page, '.scol-gear .inv')
  const gold = await box(page, '.scol-gear .gold')
  expect(gold.y).toBeGreaterThan(inventory.y)

  // Folding a domain card leaves the left column's last card where it was.
  const last = '.scol-state .pcard >> nth=-1'
  const before = await box(page, last)
  await page.locator('#deck-loadout .pcard-fold').first().click()
  expect(await box(page, last)).toEqual(before)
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
