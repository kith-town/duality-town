import { expect, test } from '@playwright/test'
import { buildBard } from './_wizard'

/** Levelling up in the sheet's frame, one step at a time (`src/builder/LevelUp.tsx`). */
test('levels a Bard from 1 to 2 through the steps', async ({ page }) => {
  await buildBard(page)
  await page
    .getByRole('link', { name: /Open sheet|Sheet/ })
    .first()
    .click()
  await page.getByRole('link', { name: 'Level up' }).click()

  const steps = page.getByRole('navigation', { name: 'Level up steps' })
  const foot = page.locator('.lvl-foot')
  // The sheet's band stays: the name, and the level going up.
  await expect(page.locator('.sheet-ident .sheet-level')).toContainText('2')
  await expect(steps.getByRole('button', { name: /Achievement/ })).toHaveAttribute(
    'aria-current',
    'step',
  )

  await page.getByRole('textbox', { name: 'New Experience' }).fill('Tavern Legend')
  await foot.getByRole('button', { name: /Advancements/ }).click()
  await page.getByRole('button', { name: 'Take' }).first().click()
  await page.locator('.pick-detail button').nth(0).click()
  await page.locator('.pick-detail button').nth(1).click()
  // The stat rows preview the raised traits.
  await expect(page.locator('.tstat.lvl-up')).toHaveCount(2)
  await page.getByRole('button', { name: 'Take' }).nth(2).click()

  await foot.getByRole('button', { name: /Domain card/ }).click()
  await page.getByRole('button', { name: 'Choose as level card' }).first().click()
  await foot.getByRole('button', { name: /Review/ }).click()
  await expect(page.locator('.lvl-review .diff')).toContainText('Tavern Legend')

  await foot.getByRole('button', { name: 'Confirm level 2' }).click()
  await expect(page.getByRole('link', { name: 'Level up' })).toBeVisible()
  await expect(page.locator('.sheet-ident .sheet-level')).toContainText('2')
})
