import { expect, test } from '@playwright/test'
import { sitAtTable } from './_seat'
import { buildBard } from './_wizard'

/** A player's way between their campaign and their own sheet. */

test('a finished sheet offers its campaign, then names it and its Fear', async ({ page }) => {
  await buildBard(page)
  const sheet = new URL(page.url()).pathname.replace(/(\/c\/[^/]+\/).*/, '$1')
  // It still carries a campaign its GM has since deleted.
  await page.evaluate(() => {
    const key = 'duality.characters.v1'
    const all = JSON.parse(localStorage.getItem(key) ?? '[]')
    const campaign = { id: 'old', table: 'old', name: 'Old', rules: { on: [], homebrew: [] } }
    localStorage.setItem(key, JSON.stringify(all.map((c: object) => ({ ...c, campaign }))))
  })
  const table = await sitAtTable(page, null)
  table.suggestions = [{ id: 's1', to: 'me', at: 1, marks: { hp: 2 } }]
  await page.goto(sheet)
  await expect(page.getByText('The Witherwild is waiting for your character.')).toBeVisible()
  await page.getByRole('button', { name: /^Play .* there$/ }).click()
  await expect(page.getByText('is waiting for your character')).toHaveCount(0)

  // The last suggestion applied leaves its Undo, and the room hears the mark from here on.
  const marked = () => (table.seats[0]?.character as { play: { hp: number } } | undefined)?.play.hp
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect.poll(marked).toBe(2)
  await page.locator('.undo-toast').getByRole('button', { name: 'Undo' }).click()
  await expect.poll(marked).toBe(0)

  await page.getByRole('link', { name: /^The Witherwild · Fear 3/ }).click()
  await expect(page).toHaveURL(/\/campaigns\/t\/e2e\/$/)
  await expect(page.getByRole('heading', { name: 'The Witherwild' })).toBeVisible()

  // Out of Hit Points on the campaign's page, the death moves are a press away.
  const said = page.getByRole('link', { name: 'Make a death move on your sheet' })
  await expect(said).toHaveCount(0)
  await page
    .getByRole('group', { name: /Hit Points/ })
    .getByRole('button')
    .last()
    .click()
  await said.click()
  await expect(page.getByRole('button', { name: 'Risk It All' })).toBeVisible()
})

test('a player with no character for a campaign can make one from it', async ({ page }) => {
  await sitAtTable(page, null)
  await page.goto('/campaigns/t/e2e/')
  await page.getByRole('link', { name: 'Make a character for The Witherwild' }).click()
  await expect(page).toHaveURL(/\/build\/c\/[^/]+\/build\//)
})

test('someone who only plays sees their campaigns first', async ({ page }) => {
  await sitAtTable(page, null)
  await page.goto('/campaigns/')
  await expect(page.getByRole('heading', { level: 2 }).first()).toContainText('play in')
  await expect(page.locator('.camp-steps')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'New campaign' }).first()).toBeVisible()
})
