import { expect, type Page, test } from '@playwright/test'
import { openSheet as openSaved } from './_sheet'
import { buildBard } from './_wizard'

/**
 * The sheet on the kit's shared layout: the name band, the traits, then a box
 * for each use (Evasion, armor and health; Hope with its feature and the Experiences; the
 * conditions; Gold), the same on every page, and Roll floating at the corner.
 * Under it Sheet, Story and Log, and on the Sheet page everything at once: the
 * left column (bonuses, class feature, features), the cards (loadout and
 * vault, no sub-tabs) and the Inventory (potions, items, carried weapons). The weapons sit in the top.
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
  await page.locator('.wz-top').getByRole('link', { name: 'Done' }).click()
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
  const [left, right] = await Promise.all([
    box(page, '.stacks > :nth-child(1)'),
    box(page, '.stacks > :nth-child(2)')
  ])
  const gear = await box(page, '#pane-gear')
  expect(state.x + state.width).toBeLessThanOrEqual(cards.x)
  expect(left.x + left.width).toBeLessThanOrEqual(right.x)
  // The gear has the room under the second stack of cards.
  expect(gear.x).toBe(right.x)
  // No sub-tabs: features, loadout and vault are all on the page.
  await expect(page.getByRole('tab')).toHaveCount(0)
  await expect(page.locator('#pane-features')).toBeVisible()
  await expect(page.locator('[data-deck="loadout"]').first()).toBeVisible()
  await expect(page.locator('[data-deck="vault"]')).toBeVisible()
  await expect(
    page.locator('.scol-state').getByRole('heading', { name: /Class Feature/ })
  ).toBeVisible()
  // Gold, Hope, the Hope feature, the Experiences and the conditions are in the top
  // boxes, above the pages: none of them is in a column.
  const grid = page.locator('.top-groups')
  for (const part of ['.vr-gold', '.hope-sec', '.vr-feature', '.vr-exp', '.conditions'])
    await expect(grid.locator(part)).toBeVisible()
  await expect(page.locator('st-sheet-columns .vr-gold')).toHaveCount(0)
  // Settled first: read while a font arrives, the two boxes are of different layouts.
  const top = await settledBox(page, '.top-groups')
  const pages = await box(page, '.sheet-tabs')
  expect(pages.y).toBeGreaterThanOrEqual(top.y + top.height)

  // Folding a domain card leaves the left column's last card, and the other stack, alone.
  const last = '.scol-state .pcard >> nth=-1'
  const beside = '.stacks > :nth-child(2) .pcard >> nth=0'
  // Their place on the page, not in the window: the click may scroll to reach the button.
  const onPage = async (b: { y: number }) => b.y + (await page.evaluate(() => window.scrollY))
  const before = await onPage(await settledBox(page, last))
  const besideBefore = await onPage(await box(page, beside))
  await page.locator('[data-deck="loadout"] .pcard-fold').first().click()
  expect(await onPage(await box(page, last))).toBeCloseTo(before, 0)
  expect(await onPage(await box(page, beside))).toBeCloseTo(besideBefore, 0)
})

const seated = { class: 'warrior', primary: 'longsword', armor: 'unarmored', name: 'Bram' }

test('the gear stays in view of the cards when the side panel shows', async ({
  page,
  isMobile
}) => {
  test.skip(isMobile, 'columns side by side need a wide screen')
  // A scar brings up the panel at the right.
  await openSaved(page, { ...seated, play: { scars: ['Grey River'] } })
  await expect(page.locator('.sheet-rail')).toBeVisible()
  const state = await box(page, '.scol-state')
  const cards = await box(page, '.scol-cards')
  const gear = await box(page, '#pane-gear')
  const rail = await box(page, '.sheet-rail')
  expect(cards.y).toBe(state.y)
  expect(gear.x).toBeGreaterThan(state.x)
  expect(gear.x + gear.width).toBeLessThanOrEqual(rail.x)
})

test('the weapons sit in the top, above the pages, on any screen', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 768, height: 1024 })
  await openSaved(page, seated)
  const weapons = page.locator('.top-groups .grp-weapons')
  await expect(weapons.getByRole('button', { name: 'Roll Longsword attack' })).toBeVisible()
  await expect(page.locator('st-sheet-columns .grp-weapons')).toHaveCount(0)
  const pages = await box(page, '.sheet-tabs')
  const w = await box(page, '.grp-weapons')
  expect(w.y + w.height).toBeLessThanOrEqual(pages.y)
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

test('Story and Log are pages of their own, under the top that stays', async ({ page }) => {
  await openSheet(page)
  const pages = page.getByRole('navigation', { name: 'Sheet pages' })
  await expect(pages.getByRole('link', { name: 'Sheet' })).toHaveAttribute('aria-current', 'page')
  await pages.getByRole('link', { name: 'Story' }).click()
  await expect(page).toHaveURL(/\/build\/c\/[^/]+\/story\/$/)
  await expect(page.getByRole('textbox', { name: 'Notes' })).toBeVisible()
  await expect(page.locator('[data-deck="loadout"]').first()).toBeHidden()
  await expect(page.locator('.top-groups .hope-sec')).toBeVisible()
  await pages.getByRole('link', { name: 'Log' }).click()
  await expect(page).toHaveURL(/\/build\/c\/[^/]+\/log\/$/)
  await expect(page.getByRole('heading', { name: 'Level-ups' })).toBeVisible()
  await pages.getByRole('link', { name: 'Sheet' }).click()
  await expect(page.locator('[data-deck="loadout"]').first()).toBeVisible()
})

test('every roll button says Roll and its tooltip names the dice', async ({ page }) => {
  await openSheet(page)
  const roll = page.locator('.traits').getByRole('button', { name: /^Roll/ }).first()
  await expect(roll).toHaveText('Roll')
  await expect(roll).toHaveAttribute('title', /2d12/)
})
