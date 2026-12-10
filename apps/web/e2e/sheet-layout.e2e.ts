import { expect, type Page, test } from '@playwright/test'
import { buildBard } from './_wizard'

/**
 * The sheet as the paper character sheet lays it out: Damage & Health, Hope,
 * Experience, gold and the class feature on the left; weapons, armor and the
 * inventory on the right; a book of tabs for the rest. Each column is one
 * stack, so a change in one never moves a card in another.
 */

/**
 * Where an element sits on the page, not in the viewport: a click that scrolls, or a fold that
 * shortens the page and pulls the scroll back, is not the layout moving.
 */
const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox()
  if (!b) throw new Error(`${selector} is not on the page`)
  const { x, y } = await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }))
  return { ...b, x: b.x + x, y: b.y + y }
}

async function openSheet(page: Page) {
  await buildBard(page)
  await page.locator('.wz-top').getByRole('link', { name: /sheet/i }).click()
  await expect(page.locator('.sheet')).toBeVisible()
}

test('a wide screen has the paper sheet two columns, and the book changes without moving them', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'columns side by side need a wide screen')
  await openSheet(page)
  const state = await box(page, '.scol-state')
  const gear = await box(page, '#pane-gear')
  const book = await box(page, '#pane-cards')
  expect(state.x + state.width).toBeLessThanOrEqual(gear.x)
  expect(gear.x + gear.width).toBeLessThanOrEqual(book.x)
  // Gear is a column here, not a tab.
  await expect(page.getByRole('tab', { name: 'Gear' })).toBeHidden()
  // The left column holds the class feature, as on paper.
  await expect(
    page.locator('.scol-state').getByRole('heading', { name: /Class Feature/ }),
  ).toBeVisible()

  // Folding a domain card leaves the left column's last card where it was.
  const last = '.scol-state > .pcard >> nth=-1'
  const before = await box(page, last)
  await page.locator('#deck-loadout .pcard-fold').first().click()
  expect(await box(page, last)).toEqual(before)

  // Another section of the book: the weapons column stays as it is.
  const weapons = await box(page, '#pane-gear')
  await page.getByRole('tab', { name: 'Features' }).click()
  await expect(page.locator('#pane-features')).toBeVisible()
  await expect(page.locator('#pane-cards')).toBeHidden()
  expect(await box(page, '#pane-gear')).toEqual(weapons)

  // The vault takes the loadout's place and the columns beside it stay put.
  await page.getByRole('tab', { name: 'Cards' }).click()
  await page.getByRole('tab', { name: /^Vault/ }).click()
  await expect(page.locator('#deck-vault')).toBeVisible()
  await expect(page.locator('#deck-loadout')).toBeHidden()
  expect(await box(page, '#pane-gear')).toEqual(weapons)
})

test('a phone shows one section at a time under the left column', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the one-column sheet is the phone layout')
  await openSheet(page)
  await expect(page.getByRole('tab', { name: 'Gear' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#pane-gear')).toBeVisible()
  await expect(page.locator('#pane-cards')).toBeHidden()
  await page.getByRole('tab', { name: 'Cards' }).click()
  await expect(page.locator('#pane-cards')).toBeVisible()
  await expect(page.locator('#pane-gear')).toBeHidden()
  await page.getByRole('tab', { name: 'Story' }).click()
  await expect(page.getByRole('textbox', { name: 'Notes' })).toBeVisible()
})
