import { expect, type Page, test } from '@playwright/test'

/** The footer's licence note, as its paragraphs are drawn on a page. */
const footerLook = (page: Page) =>
  page.locator('st-footer.site-footer .legal p').evaluateAll((ps) =>
    ps.map((p) => {
      const s = getComputedStyle(p)
      return `${s.backgroundColor} ${s.color} ${s.fontWeight} ${s.paddingInlineStart}`
    }),
  )

/** One footer on every page: the Builder's and Campaigns' own styles never reach into it. */
test('the footer looks the same on the reference, the Builder and Campaigns', async ({ page }) => {
  await page.goto('/')
  const home = await footerLook(page)
  expect(home.length).toBeGreaterThan(0)
  for (const path of ['/build/', '/campaigns/']) {
    await page.goto(path)
    expect(await footerLook(page), path).toEqual(home)
  }
})
