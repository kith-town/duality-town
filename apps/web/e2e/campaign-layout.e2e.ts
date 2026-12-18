import { expect, test } from '@playwright/test'

/**
 * A campaign page wears the layout every campaign page in the Kith Framework family
 * shares (`<st-campaign>`): the tabs sit in the plum bar right of the name, each
 * is its own page address, and the rail holds the players. Overview, the
 * campaign's home, opens on its Kith.town section: a new campaign, not on
 * Kith.town yet, says it is powered by it.
 */
test('a campaign opens on Overview, and each tab is its own page', async ({ page }) => {
  await page.goto('/campaigns/')
  await page.getByRole('button', { name: 'Start a campaign' }).first().click()
  await expect(page).toHaveURL(/\/campaigns\/g\/[^/]+\/$/)
  const tabs = page.getByRole('navigation', { name: 'Campaign' })
  await expect(tabs.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('button', { name: 'Build the first encounter' })).toBeVisible()
  await expect(page.getByRole('complementary', { name: 'The table' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Powered by Kith.town' })).toBeVisible()

  await tabs.getByRole('link', { name: 'Party' }).click()
  await expect(page).toHaveURL(/\/party\/$/)
  await expect(tabs.getByRole('link', { name: 'Party' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('textbox', { name: 'PC name' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Powered by Kith.town' })).toHaveCount(0)

  await tabs.getByRole('link', { name: 'Notes' }).click()
  await expect(page.getByRole('textbox', { name: 'Campaign notes' })).toBeVisible()

  await tabs.getByRole('link', { name: 'Table' }).click()
  await expect(page.getByRole('heading', { name: 'NPCs' })).toBeVisible()
})
