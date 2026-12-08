import { expect, test } from '@playwright/test'

/** Every list compares, and the comparison shows the picks' full cards first. */

test('environments compare as cards side by side, with a Table mode', async ({ page }) => {
  await page.goto('/environments/')
  const picks = page.locator('[data-pick]:visible')
  await picks.nth(0).check()
  await picks.nth(1).check()
  await page.locator('[data-compare-open]').click()
  const dialog = page.locator('[data-compare-dialog]')
  await expect(dialog.getByRole('button', { name: 'Cards' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  const cards = dialog.locator('.compare-cards [data-srd-card]')
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toContainText('Impulses')
  await dialog.getByRole('button', { name: 'Table' }).click()
  await expect(dialog.locator('.compare-table')).toBeVisible()
  await expect(dialog.locator('.compare-cards')).toBeHidden()
})

test('domain cards compare from the Cards view', async ({ page }) => {
  await page.goto('/domain-cards/?view=cards')
  const picks = page.locator('.dcard [data-pick]:visible')
  await picks.nth(0).check()
  await picks.nth(1).check()
  await page.locator('[data-compare-open]').click()
  await expect(page.locator('.compare-cards .dcard')).toHaveCount(2)
})
