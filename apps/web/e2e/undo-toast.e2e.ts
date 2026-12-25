import { expect, test } from '@playwright/test'
import { marks, undoLast } from './_sheet'
import { buildBard } from './_wizard'

/** A mark on the sheet shows what it changed, with Undo that puts it back. */
test('marking Hit Points shows a toast whose Undo takes the mark back', async ({ page }) => {
  await buildBard(page)
  await page.locator('.half-dark').getByRole('link', { name: 'Done' }).click()

  // Under `astro dev` its toolbar covers the foot of a phone, where the toast is.
  await page.addStyleTag({ content: 'astro-dev-toolbar { display: none }' })

  const hp = marks(page, 'Hit Points')
  await hp.getByRole('button', { name: 'Hit Points 2' }).click()
  await expect(hp).toHaveAccessibleName(/^Hit Points: 2 of/)

  const toast = page.locator('.undo-toast')
  await expect(toast).toContainText('Marked 2 Hit Points')
  // One Undo at a time: on a phone the bar under it has it.
  await expect(
    page
      .locator('.undo-toast, .fabs')
      .getByRole('button', { name: 'Undo' })
      .filter({ visible: true })
  ).toHaveCount(1)
  await undoLast(page)
  await expect(hp).toHaveAccessibleName(/^Hit Points: 0 of/)
  await expect(toast).toBeHidden()
})

test('Undo goes back more than one mark, and names the next', async ({ page }) => {
  await buildBard(page)
  await page.locator('.half-dark').getByRole('link', { name: 'Done' }).click()
  await page.addStyleTag({ content: 'astro-dev-toolbar { display: none }' })
  const hp = marks(page, 'Hit Points')
  for (const n of [1, 2, 3]) {
    await hp.getByRole('button', { name: `Hit Points ${n}` }).click()
    await expect(hp).toHaveAccessibleName(new RegExp(`^Hit Points: ${n} of`))
  }
  const undo = page.locator('.fab-undo')
  await expect(undo).toHaveAttribute('title', /^Undo: Marked/)
  for (const n of [2, 1, 0]) {
    await undoLast(page)
    await expect(hp).toHaveAccessibleName(new RegExp(`^Hit Points: ${n} of`))
  }
  await expect(undo).toHaveCount(0)
})
