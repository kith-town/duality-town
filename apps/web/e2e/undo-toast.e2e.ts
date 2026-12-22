import { expect, test } from '@playwright/test'
import { buildBard } from './_wizard'

/** A mark on the sheet shows what it changed, with Undo that puts it back. */
test('marking Hit Points shows a toast whose Undo takes the mark back', async ({ page }) => {
  await buildBard(page)
  await page.locator('.wz-top').getByRole('link', { name: /sheet/i }).click()

  // Under `astro dev` its toolbar covers the foot of a phone, where the toast is.
  await page.addStyleTag({ content: 'astro-dev-toolbar { display: none }' })

  const hp = page.locator('.vitals-row').getByRole('group', { name: /^Hit Points: / })
  await hp.getByRole('button', { name: 'Hit Points 2' }).click()
  await expect(hp).toHaveAccessibleName(/^Hit Points: 2 of/)

  const toast = page.locator('.undo-toast')
  await expect(toast).toContainText('Marked 2 Hit Points')
  await toast.getByRole('button', { name: 'Undo' }).click()
  await expect(hp).toHaveAccessibleName(/^Hit Points: 0 of/)
  await expect(toast).toBeHidden()
})
