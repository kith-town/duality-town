import { expect, type Page, test } from '@playwright/test'
import { buildBard } from './_wizard'

/** On a phone the inventory is under the Gear tab; wider, it is a column of its own. */
async function openGear(page: Page) {
  const tab = page.getByRole('tab', { name: 'Gear' })
  if (await tab.isVisible()) await tab.click()
}

/** Items the player writes in on the sheet: add, edit, remove, and kept on reload. */

test('a custom item is added with a count and note, edited, kept and removed', async ({ page }) => {
  await buildBard(page)
  await page.locator('.wz-top').getByRole('link', { name: /sheet/i }).click()
  await openGear(page)
  const inv = page.locator('.ecard:has(.inv)')
  const add = inv.getByRole('form', { name: 'Add an item' })

  await add.getByRole('textbox', { name: 'Add an item' }).fill('Lantern oil')
  await add.getByRole('button', { name: 'One more' }).click()
  await add.getByRole('button', { name: 'One more' }).click()
  await add.getByRole('textbox', { name: 'Note' }).fill('Burns an hour a flask')
  await add.getByRole('button', { name: 'Add' }).click()

  const row = inv.getByRole('button', { name: 'Edit Lantern oil' })
  await expect(row).toContainText('Lantern oil ×3')
  await expect(row).toContainText('Burns an hour a flask')

  await row.click()
  const edit = inv.getByRole('form', { name: 'Edit Lantern oil' })
  await edit.getByRole('textbox', { name: 'Item name' }).fill('Lamp oil')
  await edit.getByRole('button', { name: 'One fewer' }).click()
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(inv.getByRole('button', { name: 'Edit Lamp oil' })).toContainText('Lamp oil ×2')

  await page.reload()
  await openGear(page)
  await expect(inv.getByRole('button', { name: 'Edit Lamp oil' })).toContainText('Lamp oil ×2')

  await inv.getByRole('button', { name: 'Remove Lamp oil' }).click()
  await expect(inv.getByRole('button', { name: 'Edit Lamp oil' })).toHaveCount(0)
})
