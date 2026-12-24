import { expect, test } from '@playwright/test'
import { toTab } from './_sheet'
import { buildBard } from './_wizard'

/** The finishing pass: touch targets, the header at 320px and the dark theme. */

test('every control on a phone sheet is at least 40px to press', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch sizes apply to touch screens')
  await buildBard(page)
  await page.locator('.half-dark').getByRole('link', { name: 'Done' }).click()
  await expect(page.locator('.halves')).toBeVisible()
  for (const tab of ['Play', 'Features', 'Gear', 'Story', 'Log'] as const) {
    await toTab(page, tab)
    const small = await page.locator('main').evaluate(main =>
      [...main.querySelectorAll<HTMLElement>('button, a, input, select, summary, [role="button"]')]
        .filter(el => {
          const r = el.getBoundingClientRect()
          if (r.width === 0 || r.height === 0 || el.classList.contains('sr-only')) return false
          // Something set in a line of text (a name, a sentence) is exempt (WCAG 2.5.8).
          if (getComputedStyle(el).display === 'inline') return false
          return r.height < 39.5 || r.width < 39.5
        })
        .map(el => `${el.tagName} ${el.className} "${el.textContent?.trim().slice(0, 20)}"`)
    )
    expect.soft(small, tab).toEqual([])
  }
})

test('the header keeps the lockup, search, theme and sign-in on one row at 320px', async ({
  page,
  isMobile
}) => {
  // A phone's scrollbar lies over the page; a desktop one at 320px takes 15px of the row.
  test.skip(!isMobile, 'a 320px screen is a phone')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  const top = async (selector: string) =>
    (await page.locator(selector).first().boundingBox())?.y ?? -1
  const lockup = await top('.site-header .lockup')
  await expect(page.locator('.search-button')).toBeVisible()
  expect(Math.abs((await top('.search-button')) - lockup)).toBeLessThan(12)
  expect(Math.abs((await top('.account')) - lockup)).toBeLessThan(12)
  expect(Math.abs((await top('.theme-toggle')) - lockup)).toBeLessThan(12)
  const account = await page.locator('.account').boundingBox()
  expect(account && account.x + account.width <= 320).toBe(true)
})

test('the header toggle moves System, Light, Dark, and the choice is kept', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  const html = page.locator('html')
  const toggle = page.locator('.site-header .theme-toggle button')
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-label', /^Theme: Light/)
  await expect(html).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await expect(html).toHaveAttribute('data-theme', 'light')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-label', /^Theme: Dark/)
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  // A page's first press always changes what is on screen, so System, dark here too, comes later.
  await toggle.click()
  await expect(html).toHaveAttribute('data-theme', 'light')
  await toggle.click()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-label', /^Theme: System/)
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(html).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await expect(html).toHaveAttribute('data-theme', 'light')
})

test('with no choice made, the site follows the device', async ({ page }) => {
  const html = page.locator('html')
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(html).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await expect(html).toHaveAttribute('data-theme', 'light')
})
