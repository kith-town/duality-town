import { expect, test } from '@playwright/test'
import { sheetWindow } from './_sheet'
import { buildBard } from './_wizard'

/**
 * Who can read a sheet, from Share (the kit's st-share): its link is
 * the sheet's own address, public until the player makes it Private.
 */
test('the sheet is public by its address until made Private', async ({ page }) => {
  await buildBard(page)
  await page.locator('.half-dark').getByRole('link', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Share', exact: true }).click()

  const dialog = sheetWindow(page, 'Share')
  const anyone = dialog.getByRole('radio', { name: /anyone with the link/i })
  const hidden = dialog.getByRole('radio', { name: /private/i })
  await expect(anyone).toBeChecked()
  const address = dialog.getByRole('textbox', { name: 'This sheet’s link' })
  await expect(address).toHaveValue(/\/build\/c\/[^/]+\/$/)
  await expect(dialog.getByRole('button', { name: 'Copy this sheet’s link' })).toBeVisible()

  await hidden.check()
  await expect(hidden).toBeChecked()
  await expect(address).toBeHidden()
  await expect(page.locator('.private').first()).toHaveText('Private')
  await expect(dialog).toContainText('Anyone else who opens the link sees nothing')

  await anyone.check()
  await expect(address).toBeVisible()
})
