import { expect, type Locator, type Page, test } from '@playwright/test'
import { openSheet } from './_sheet'

/** Nothing slides under the reader: what is on a page keeps its place as the page fills in or is used. */

/** Where each stands on the page, to the pixel, once its fonts are in. */
const places = (...parts: Locator[]) =>
  Promise.all(
    parts.map(async part => {
      const box = await part.evaluate(async el => {
        await document.fonts.ready
        const { x, y, width } = el.getBoundingClientRect()
        return [x + window.scrollX, y + window.scrollY, width]
      })
      return box.map(Math.round)
    })
  )

/** The answer to "who is here" waits until the returned call. */
async function holdSession(page: Page): Promise<() => void> {
  let release = () => {}
  const gate = new Promise<void>(done => {
    release = done
  })
  await page.route('**/auth/session/', async route => {
    await gate
    await route.fulfill({ status: 401, json: {} })
  })
  return release
}

test('the header is drawn once, whoever turns out to be here', async ({ page }) => {
  const release = await holdSession(page)
  await page.goto('/weapons/')
  const parts = [page.locator('.header-search'), page.locator('main h1')]
  const account = page.locator('.site-header [data-account]')
  await expect(account).toHaveAttribute('data-waiting')
  await expect(account).toBeHidden()
  const before = await places(...parts)
  release()
  await expect(account).toBeVisible()
  expect(await places(...parts)).toEqual(before)
})

test('typing in a list’s filter keeps every column where it is', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone draws rows, not columns')
  await page.goto('/subclasses/')
  const heads = page.locator('.view-rows table').first().locator('thead th')
  const columns = async () => places(...(await heads.all()))
  const before = await columns()
  await page.locator('[data-filter]').fill('syndicate')
  await expect(page.locator('.view-rows tbody tr:visible')).toHaveCount(1)
  // The class, a cell its rows share, stays with the row that is left.
  await expect(page.locator('.view-rows tbody tr:visible')).toContainText('Rogue')
  expect(await columns()).toEqual(before)
})

test('a roll leaves the sheet’s buttons where they were', async ({ page }) => {
  await openSheet(page, {
    class: 'guardian',
    traits: { agility: 2, strength: 1, finesse: 1, instinct: 0, presence: 0, knowledge: -1 }
  })
  const parts = [
    page.getByRole('button', { name: /^Roll(, last roll|$)/ }).first(),
    // Undo stands over Roll, or beside it on a phone, only once there is something to undo.
    page.locator('.weapons')
  ]
  const before = await places(...parts)
  // Without the pointer: Playwright scrolls the page for what keeps to the window's foot.
  await parts[0]?.dispatchEvent('click')
  const tray = page.getByRole('region', { name: 'Dice' })
  await tray.getByRole('button', { name: '+2 Agility' }).click()
  await tray.getByRole('button', { name: 'Roll', exact: true }).click()
  await expect(tray.getByRole('button', { name: 'Done' })).toBeVisible()
  // The floating buttons step aside while the tray, which has its own Roll, is open.
  await page.keyboard.press('Escape')
  expect(await places(...parts)).toEqual(before)
})

test('a filtered list prints whole, and is measured whole when its view changes', async ({
  page,
  isMobile
}) => {
  test.skip(isMobile, 'a phone draws rows, not columns')
  await page.goto('/subclasses/?view=cards')
  const filter = page.locator('[data-filter]')
  await filter.fill('syndicate')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await filter.fill('guild')
  const table = page.locator('.view-rows table').first()
  const spills = () =>
    table.evaluate(
      el =>
        [...el.querySelectorAll<HTMLElement>('tr:not([hidden]) td.name')].filter(
          td => td.scrollWidth > td.clientWidth + 1
        ).length
    )
  expect(await spills()).toBe(0)
  await page.emulateMedia({ media: 'print' })
  await expect(table).toHaveCSS('table-layout', 'auto')
})

/** How far what is on the page has moved since it opened, as the browser scores it. */
const shifted = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>(done => {
        let sum = 0
        const seen = new PerformanceObserver(list => {
          for (const entry of list.getEntries())
            sum += (entry as unknown as { value: number }).value
        })
        seen.observe({ type: 'layout-shift', buffered: true })
        setTimeout(() => done(sum), 300)
      })
  )

for (const path of [
  '/build/',
  '/campaigns/',
  '/account/',
  '/sign-in/',
  '/feedback/',
  '/build/c/nobody-has-it/',
  '/campaigns/join/nobody-has-it/'
])
  test(`${path} opens without moving, however late the answers are`, async ({ page }) => {
    const release = await holdSession(page)
    await page.route('**/api/{sheets,tables}/**', route => route.fulfill({ status: 404, json: {} }))
    await page.goto(path)
    // Loading: ghost boxes stand where the words will be, and the footer waits for them to come.
    if (path.startsWith('/build/c/') || path === '/account/')
      await expect(page.locator('main [data-waiting-page] st-ghost')).toBeVisible()
    release()
    await expect(page.locator('.site-header [data-account]')).toBeVisible()
    await expect(page.locator('main [data-waiting-page]')).toHaveCount(0)
    await expect(page.locator('.site-footer')).toHaveCSS('visibility', 'visible')
    expect(await shifted(page)).toBeLessThan(0.02)
  })
