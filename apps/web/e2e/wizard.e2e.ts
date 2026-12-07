import { expect, test } from '@playwright/test'
import { buildBard, next, wizard } from './_wizard'

/**
 * The character creation wizard (`src/builder/Builder.tsx`), walked the way a
 * player walks it: every required step, from a new character to a sheet ready
 * to play. Characters live in the browser (localStorage), so each test starts
 * from an empty roster.
 */

test('a new character goes from the roster to a sheet ready to play', async ({ page }) => {
  await buildBard(page)
  await page.getByRole('textbox', { name: 'Character name' }).fill('Wren')

  // Story is optional: the last page says nothing is left to choose.
  await next(page, 'Story')
  await expect(wizard(page)).toContainText('Everything the SRD asks for is chosen')

  await page.locator('.wz-top').getByRole('link', { name: /sheet/i }).click()
  await expect(page.getByRole('heading', { name: /Wren/i })).toBeVisible()
  await expect(page.getByText(/This character is not finished/)).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Level up' })).toBeVisible()
})

test('the roster, the wizard and the sheet count the same six steps', async ({ page }) => {
  await page.goto('/build/')
  await page.getByRole('button', { name: 'Start a character' }).click()
  await wizard(page).getByRole('button', { name: /^Bard/ }).first().click()
  await wizard(page).getByRole('button', { name: 'Select Troubadour' }).click()
  await expect(page.locator('.wz-progress')).toContainText('1/6')

  await page.locator('.wz-top').getByRole('link', { name: /sheet/i }).click()
  await expect(page.getByText('This character is not finished: 1 of 6 steps done.')).toBeVisible()

  await page.goto('/build/')
  await expect(page.getByText('Unfinished: 1 of 6 steps')).toBeVisible()
})

test('an empty roster offers one way to start', async ({ page }) => {
  await page.goto('/build/')
  await expect(page.getByRole('button', { name: 'Start a character' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'New character' })).toHaveCount(0)
})
