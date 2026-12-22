import { expect, test } from '@playwright/test'

/**
 * A campaign page wears the layout every campaign page in the Kith Framework family
 * shares (`<st-campaign>`): Fear, the nearest countdown and the tabs stay under
 * the plum bar whatever tab is open, each tab is its own page address, and the
 * rail holds the players. Overview, the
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

test('Fear, the next countdown and the tabs hold still on every tab', async ({ page }) => {
  await page.goto('/campaigns/')
  await page.getByRole('button', { name: 'Start a campaign' }).first().click()
  const next = page.getByRole('region', { name: 'Next countdown' })
  await expect(next).toContainText('None running')
  await page.getByRole('textbox', { name: 'Countdown name' }).fill('The bridge burns')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await next.getByRole('button', { name: 'Take one off The bridge burns' }).click()
  await expect(next.getByTitle('3 left of 4')).toBeVisible()
  await next.getByRole('button', { name: 'Put one back on The bridge burns' }).click()
  await expect(next.getByTitle('4 left of 4')).toBeVisible()
  await page.getByRole('button', { name: 'Gain a Fear' }).click()
  await expect(page.getByRole('heading', { name: 'Fear 1/12' })).toBeVisible()

  const tabs = page.getByRole('navigation', { name: 'Campaign' })
  const place = () => tabs.evaluate(el => el.getBoundingClientRect().top + window.scrollY)
  const before = await place()
  for (const name of ['Party', 'Table', 'Notes']) {
    await tabs.getByRole('link', { name }).click()
    await expect(tabs.getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('heading', { name: 'Fear 1/12' })).toBeVisible()
    expect(await place()).toBe(before)
  }
})

test('the tabs fit the narrowest phones, however many each one counts', async ({ page }) => {
  await page.goto('/campaigns/')
  await page.getByRole('button', { name: 'Start a campaign' }).first().click()
  const tabs = page.getByRole('navigation', { name: 'Campaign' })
  await expect(tabs).toBeVisible()
  await tabs.evaluate(el => {
    for (const count of el.querySelectorAll('small')) count.textContent = '24'
  })
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 700 })
    expect(await tabs.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
  }
})
