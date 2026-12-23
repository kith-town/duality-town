import { expect, test } from '@playwright/test'
import { toTab } from './_sheet'
import { buildBard } from './_wizard'

/** Items the player writes in on the sheet: add, edit, remove, and kept on reload. */

test('a custom item is added with a count and note, edited, kept and removed', async ({ page }) => {
  await buildBard(page)
  await page.locator('.half-dark').getByRole('link', { name: 'Done' }).click()
  await toTab(page, 'Gear')
  const inv = page.getByRole('region', { name: 'Carrying' })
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
  await expect(inv.getByRole('button', { name: 'Edit Lamp oil' })).toContainText('Lamp oil ×2')

  await inv.getByRole('button', { name: 'Remove one Lamp oil' }).click()
  await expect(inv.getByRole('button', { name: 'Edit Lamp oil' })).not.toContainText('×')
  await inv.getByRole('button', { name: 'Remove Lamp oil' }).click()
  await expect(inv.getByRole('button', { name: 'Edit Lamp oil' })).toHaveCount(0)
})
