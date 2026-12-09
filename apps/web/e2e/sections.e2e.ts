import { expect, test } from '@playwright/test'

/** Rules pages: the contents link to real headings, and a lost address is offered a page. */

test('every contents entry on a rules page leads to a heading on it', async ({ page }) => {
  await page.goto('/rules/combat/')
  const toc = page.locator('.toc-box')
  // Folded above the text on a phone; a tap opens it.
  if (!(await toc.evaluate((d: HTMLDetailsElement) => d.open))) await toc.locator('summary').click()
  const hrefs = await toc.locator('li a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
  expect(hrefs.length).toBeGreaterThan(1)
  for (const href of hrefs) await expect(page.locator(`[id="${href?.slice(1)}"]`)).toHaveCount(1)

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
    /\/classes\/bard\/$/,
  )
})
