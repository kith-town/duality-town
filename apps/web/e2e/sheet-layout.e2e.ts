import { expect, type Page, test } from '@playwright/test'
import { buildBard } from './_wizard'

/**
 * The sheet's three columns: what is marked, what the character does, and the
 * book. Each is one stack, so a change in one never moves a card in another.
 */

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox()
  if (!b) throw new Error(`${selector} is not on the page`)
  return b
}

async function openSheet(page: Page) {
  await buildBard(page)
  await page.locator('.wz-top').getByRole('link', { name: /sheet/i }).click()
  await expect(page.locator('.sheet')).toBeVisible()
}

test('a wide screen has three columns, and the book changes without moving the others', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'three columns need a wide screen')
  await openSheet(page)
  const state = await box(page, '.scol-state')
  const act = await box(page, '#pane-act')
  const book = await box(page, '#pane-features')
  expect(state.x + state.width).toBeLessThanOrEqual(act.x)
  expect(act.x + act.width).toBeLessThanOrEqual(book.x)
  // Actions is a column here, not a tab.
  await expect(page.getByRole('tab', { name: 'Actions' })).toBeHidden()

  // Folding a card in the middle column leaves the first card of the book where it was.
  const feature = '#pane-features .pcard'
  const before = await box(page, feature)
  await page.locator('#deck-loadout .pcard-fold').first().click()
  expect(await box(page, feature)).toEqual(before)

  // Another section of the book: the middle column stays as it is.
  const hand = await box(page, '#deck-loadout')
  await page.getByRole('tab', { name: 'Gear' }).click()
  await expect(page.locator('#pane-gear')).toBeVisible()
  await expect(page.locator('#pane-features')).toBeHidden()
  expect(await box(page, '#deck-loadout')).toEqual(hand)

  // The vault takes the loadout's place and nothing beside it moves.
  const gear = await box(page, '#pane-gear')
  await page.getByRole('tab', { name: /^Vault/ }).click()
  await expect(page.locator('#deck-vault')).toBeVisible()
  await expect(page.locator('#deck-loadout')).toBeHidden()
  expect(await box(page, '#pane-gear')).toEqual(gear)
})

test('a phone shows one section at a time under what is marked', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the one-column sheet is the phone layout')
  await openSheet(page)
  await expect(page.getByRole('tab', { name: 'Actions' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#pane-act')).toBeVisible()
  await expect(page.locator('#pane-features')).toBeHidden()
  await page.getByRole('tab', { name: 'Features' }).click()
  await expect(page.locator('#pane-features')).toBeVisible()
  await expect(page.locator('#pane-act')).toBeHidden()
  await page.getByRole('tab', { name: 'Story' }).click()
  await expect(page.getByRole('textbox', { name: 'Notes' })).toBeVisible()
})
