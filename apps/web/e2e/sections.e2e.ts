import { expect, type Page, test } from '@playwright/test'

/** Long pages: the contents link to real headings, and a lost address is offered a page. */

/** What is on the page, or in its chapter. Folded above the text on a phone; a tap opens it. */
async function contents(page: Page) {
  const toc = page.locator('.toc-box')
  if (!(await toc.evaluate((d: HTMLDetailsElement) => d.open))) await toc.locator('summary').click()
  return toc
}

for (const path of [
  '/rules/combat/',
  // The SRD names two of its sections "Tier 1", under adversaries and under environments.
  '/rules/adversaries-and-environments/',
  '/changelog/',
  '/bot/terms/',
  '/privacy/'
]) {
  test(`every section in the contents of ${path} is one heading on it`, async ({ page }) => {
    await page.goto(path)
    const toc = await contents(page)
    const ids = await toc
      .locator('a[href^="#"]')
      .evaluateAll(as => as.map(a => (a as HTMLAnchorElement).hash.slice(1)))
    expect(ids.length).toBeGreaterThan(1)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) await expect(page.locator(`[id="${id}"]`)).toHaveCount(1)
  })
}

test('a rules page lists its chapter beside it, open at the page you are on', async ({
  page,
  isMobile
}) => {
  if (!isMobile) await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/rules/gold/')
  const toc = await contents(page)
  const here = toc.locator('a[aria-current="page"]')
  await expect(here).toHaveText('Gold')
  await expect(toc.getByRole('link', { name: 'Combat', exact: true })).toHaveAttribute(
    'href',
    /\/rules\/combat\/$/
  )
  if (isMobile) return
  // The last of a list longer than the window has room for, on a page that is not made to scroll.
  await expect(here).toBeInViewport({ ratio: 0.9 })
  expect(await toc.evaluate(t => t.scrollHeight > t.clientHeight)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(900)
  // While there is more below, the list's foot fades: at its end, as here, it does not.
  const fade = () => toc.evaluate(t => getComputedStyle(t).getPropertyValue('--more'))
  expect(await fade()).toBe('0px')
  await toc.evaluate(t => t.scrollTo(0, 0))
  await expect.poll(fade).not.toBe('0px')
})

test('short contents stay beside a long text to its end', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a narrow window has them above the text')
  // Room for them over the footer.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/privacy/')
  await page.evaluate(() => document.documentElement.scrollIntoView({ block: 'end' }))
  await expect(page.locator('.site-footer')).toBeInViewport({ ratio: 0.9 })
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.toc-box a').first()).toBeInViewport({ ratio: 1 })
})

test('a section in the contents leads to it', async ({ page }) => {
  await page.goto('/rules/combat/')
  const toc = await contents(page)
  await toc.getByRole('link', { name: 'Hit Points & Damage Thresholds' }).click()
  await expect(page).toHaveURL(/#hit-points-damage-thresholds$/)
  await expect(page.locator('h3:target')).toHaveText(/Hit Points & Damage Thresholds/)
})

test('a section heading carries a link to itself', async ({ page }) => {
  await page.goto('/rules/combat/')
  const link = page.locator('#evasion .permalink')
  await expect(link).toHaveAttribute('href', '#evasion')
})

test('a mistyped address suggests the nearest page', async ({ page }) => {
  await page.goto('/classes/bardd/')
  const box = page.locator('.did-you-mean')
  await expect(box).toBeVisible()
  await expect(box.getByRole('link', { name: 'Bard' })).toHaveAttribute(
    'href',
    /\/classes\/bard\/$/
  )
})
