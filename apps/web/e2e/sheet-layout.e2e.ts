import { expect, type Page, test } from '@playwright/test'
import { openSheet, sheetTabs, toTab } from './_sheet'

/**
 * The sheet in two halves. The dark one holds what you mark and stays in view; the light one holds
 * what you do, a page at a time (Play, Features, Gear, Story and Log), each at its own address.
 * Beside each other on a wide screen; on a phone the name, the tabs and the numbers come first, the marks in full are Play's,
 * and the tabs and the numbers stay at the top.
 */

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox()
  if (!b) throw new Error(`${selector} is not on the page`)
  return b
}

const seated = {
  class: 'warrior',
  subclass: 'call-of-the-brave',
  primary: 'longsword',
  armor: 'unarmored',
  name: 'Bram',
  cards: ['get-back-up', 'not-good-enough'],
  play: { vault: ['not-good-enough'] }
}

test('beside each other, the dark half stays while the light half scrolls', async ({
  page,
  isMobile
}) => {
  test.skip(isMobile, 'the halves are side by side on a wide screen')
  await page.setViewportSize({ width: 1280, height: 1000 })
  await openSheet(page, seated)
  const dark = await box(page, '.half-dark')
  const light = await box(page, '.half-light')
  expect(dark.x + dark.width).toBeLessThanOrEqual(light.x)
  expect(dark.y).toBe(light.y)
  // One colour from head to foot, however much longer the other half is.
  expect(dark.height).toBeCloseTo(light.height, 0)
  await page.getByRole('region', { name: 'Vault' }).scrollIntoViewIfNeeded()
  await page.mouse.wheel(0, 2000)
  await expect(page.locator('.vital-hp')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.ph')).toHaveCount(0)
})

test('a dark half taller than the window sticks by its foot', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the halves are side by side on a wide screen')
  await page.setViewportSize({ width: 1280, height: 480 })
  await openSheet(page, seated)
  // Everything in it can be reached, and what is last stays in view.
  await page.getByRole('region', { name: 'Vault' }).scrollIntoViewIfNeeded()
  await expect(page.locator('.hope-feature')).toBeInViewport({ ratio: 1 })
})

test('on a phone the name, the tabs and the numbers come first, and stay', async ({
  page,
  isMobile
}) => {
  test.skip(!isMobile, 'a wide screen has the dark half in view')
  await openSheet(page, seated)
  const tabs = sheetTabs(page)
  const [who, pages, dark, light] = [
    await box(page, '.ph-who'),
    await box(page, '.ph-tabs'),
    await box(page, '.half-dark'),
    await box(page, '.half-light')
  ]
  expect(who.y + who.height).toBeLessThanOrEqual(pages.y + 1)
  expect(pages.y + pages.height).toBeLessThanOrEqual(dark.y + 1)
  expect(dark.y + dark.height).toBeLessThanOrEqual(light.y + 1)
  await expect(page.getByRole('heading', { name: 'Bram' })).toHaveCount(1)
  // On Play the numbers come once the marks have gone.
  const bar = page.getByRole('group', { name: 'Marks' })
  await expect(bar).toHaveCount(0)
  await page.getByRole('region', { name: 'Vault' }).scrollIntoViewIfNeeded()
  await expect(tabs).toBeInViewport({ ratio: 1 })
  await expect(bar).toBeInViewport({ ratio: 1 })
  await expect(bar).toContainText('Evasion')
  await expect(bar).toContainText(/Major \d+, Severe \d+/)
  await bar.getByRole('button', { name: /HP$/ }).click()
  const more = page.getByRole('button', { name: 'HP: one more' })
  const size = await more.boundingBox()
  expect(Math.min(size?.width ?? 0, size?.height ?? 0)).toBeGreaterThanOrEqual(44)
  await more.click()
  await expect(bar).toContainText('1/6')
  // A page opened from there opens at its start, with the numbers and without the marks.
  await tabs.getByRole('link', { name: 'Story' }).click()
  await expect(page).toHaveURL(/\/story\/$/)
  await expect(page.locator('.half-dark')).toBeHidden()
  await expect(bar).toBeInViewport({ ratio: 1 })
  const top = await box(page, '.half-light')
  expect(top.y).toBeGreaterThanOrEqual(0)
})

test('each page has its own address, and shows only its own', async ({ page, isMobile }) => {
  await openSheet(page, seated)
  const tabs = page.getByRole('navigation', { name: 'Sheet pages' })
  const shows = {
    Play: page.getByRole('region', { name: 'Loadout' }),
    Features: page.locator('.blk', { hasText: 'Attack of Opportunity' }),
    Gear: page.getByRole('region', { name: 'Carrying' }),
    Story: page.getByRole('textbox', { name: 'Notes' }),
    Log: page.getByRole('heading', { name: 'Level-ups' })
  }
  await expect(tabs.getByRole('link')).toHaveText(Object.keys(shows))
  for (const name of Object.keys(shows) as (keyof typeof shows)[]) {
    if (name !== 'Play') await toTab(page, name)
    await expect(page).toHaveURL(
      name === 'Play'
        ? /\/build\/c\/[^/]+\/$/
        : new RegExp(`/build/c/[^/]+/${name.toLowerCase()}/$`)
    )
    await expect(tabs.getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
    for (const [other, there] of Object.entries(shows))
      await expect(there, `${other} on ${name}`).toBeVisible({ visible: other === name })
    // The marks stay beside every page; on a phone they are Play's.
    await expect(page.locator('.half-dark .vital-hp')).toBeVisible({
      visible: !isMobile || name === 'Play'
    })
  }
  await page.reload()
  await expect(shows.Log).toBeVisible()
})

test('the Undo message never covers the dice tray', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 760, height: 900 })
  await openSheet(page, seated)
  await page.getByRole('button', { name: 'Attack with Longsword' }).click()
  await page
    .locator('.hope-box')
    .getByRole('button', { name: 'Hope 3' })
    .evaluate(b => (b as HTMLElement).click())
  await expect(page.locator('.undo-toast')).toContainText('Hope')
  const toast = await box(page, '.undo-toast')
  const last = await box(page, '.dice > .win-body')
  const tray = await box(page, '.dice')
  // Beside the tray, or in the empty strip under its last line.
  expect(toast.y >= last.y + last.height || toast.x + toast.width <= tray.x).toBe(true)
})
