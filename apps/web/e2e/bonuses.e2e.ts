import { expect, test } from '@playwright/test'
import { openSheet } from './_sheet'

/** Bonuses set by hand on the sheet: they count, say why, and can be undone or removed. */

test('a bonus set by hand counts, says what it is from, and comes off', async ({ page }) => {
  await openSheet(page, { class: 'bard', traits: { agility: 1 } })
  const box = page.getByRole('region', { name: 'Bonuses' })
  await expect(page.locator('.def-num')).toContainText('10')
  await box.getByLabel('Add a bonus to').selectOption('Evasion')
  await box.getByRole('button', { name: 'Raise' }).click()
  await box.getByLabel('What it is from').fill('Cloak of leaves')
  await box.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.locator('.def-num')).toContainText('12')
  await expect(box.getByText('Cloak of leaves')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).last().click()
  await expect(page.locator('.def-num')).toContainText('10')

  await box.getByLabel('Add a bonus to').selectOption('Evasion')
  await box.getByRole('button', { name: 'Lower' }).click()
  await box.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.locator('.def-num')).toContainText('9')
  await box.getByRole('button', { name: 'Remove −1 Evasion' }).click()
  await expect(page.locator('.def-num')).toContainText('10')
})
