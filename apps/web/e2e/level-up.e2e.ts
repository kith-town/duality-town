import { expect, test } from '@playwright/test'
import { buildBard } from './_wizard'

/** Levelling up in the sheet's frame, one step at a time (`src/builder/LevelUp.tsx`). */
test('levels a Bard from 1 to 2 through the steps', async ({ page, isMobile }) => {
  await buildBard(page)
  await page.getByRole('link', { name: 'Done' }).first().click()
  await page.getByRole('link', { name: 'Level up' }).click()

  const steps = page.getByRole('navigation', { name: 'Level up steps' })
  const foot = page.locator('.lvl-foot')
  // The level going up, in words and on the seal between the halves.
  const dark = page.locator('.half-dark')
  if (isMobile) {
    // A phone opens on the choices: what is known waits under the title.
    const numbers = dark.getByRole('list', { name: 'Your numbers after this level' })
    await expect(numbers).toHaveCount(0)
    await dark.getByRole('button', { name: 'Level up' }).click()
    await expect(numbers).toBeVisible()
  }
  await expect(dark).toContainText('Level 1 to 2, tier 2')
  await expect(steps.getByRole('button', { name: /Achievement/ })).toHaveAttribute(
    'aria-current',
    'step'
  )

  await page.getByRole('textbox', { name: 'New Experience' }).fill('Tavern Legend')
  await foot.getByRole('button', { name: /Advancements/ }).click()
  await page.getByRole('button', { name: 'Take' }).first().click()
  await page.locator('.pick-detail button').nth(0).click()
  await page.locator('.pick-detail button').nth(1).click()
  // The dark half has the two raised traits as they will be.
  const traits = page.getByRole('list', { name: 'Your traits after this level' })
  await expect(traits.locator('.up')).toHaveCount(2)
  await page.getByRole('button', { name: 'Take' }).nth(2).click()

  await foot.getByRole('button', { name: /Domain card/ }).click()
  // The card level looked at stays, through other steps and when a card is given back.
  const level1 = page.getByRole('button', { name: 'Level 1', exact: true })
  await level1.click()
  await page
    .getByRole('button', { name: /^Select/ })
    .first()
    .click()
  await foot.getByRole('button', { name: /Review/ }).click()
  await steps.getByRole('button', { name: /Domain card/ }).click()
  await page.locator('.blk.on button').first().click()
  await expect(level1).toHaveAttribute('aria-pressed', 'true')
  await page
    .getByRole('button', { name: /^Select/ })
    .first()
    .click()
  await foot.getByRole('button', { name: /Review/ }).click()
  await expect(page.locator('.lvl-review .diff')).toContainText('Tavern Legend')

  await foot.getByRole('button', { name: 'Confirm level 2' }).click()
  await expect(page.getByRole('link', { name: 'Level up' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Level 2, tier 2' })).toBeVisible()
})
