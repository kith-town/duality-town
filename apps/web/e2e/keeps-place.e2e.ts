import { expect, type Page, test } from '@playwright/test'
import { openCampaign } from './campaign'

/** The keyboard keeps its place when what it pressed goes, and each page names its tab. */

const lost = (page: Page) => page.evaluate(() => document.activeElement === document.body)

test('a deleted countdown hands the focus on, and one without a name says so', async ({ page }) => {
  await openCampaign(page, {
    name: 'The Witherwild',
    countdowns: ['Rot', 'Rain'].map((name, i) => ({
      id: `k${i}`,
      name,
      start: 4,
      value: 4,
      kind: 'standard',
      loop: false,
      triggered: 0
    }))
  })
  await page.getByRole('button', { name: 'New countdown' }).click()
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText('Give the countdown a name.')).toBeVisible()
  await page.getByRole('textbox', { name: 'Countdown name' }).fill('Fog')
  await expect(page.getByText('Give the countdown a name.')).toHaveCount(0)

  await page.getByRole('button', { name: 'Rot', exact: true }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Delete Rot' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.undo-toast')).toContainText('Rot')
  await expect.poll(() => lost(page)).toBe(false)
})

test('a campaign deleted from the list hands the focus on', async ({ page }) => {
  await openCampaign(page)
  await page.goto('/campaigns/')
  await page.getByRole('button', { name: /^Delete / }).focus()
  await page.keyboard.press('Enter')
  await page.locator('st-confirm').getByRole('button', { name: 'Delete campaign' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: /^Delete / })).toHaveCount(0)
  await expect.poll(() => lost(page)).toBe(false)
})

test('a stepper at its end keeps the focus', async ({ page }) => {
  await openCampaign(page, { fear: 1 })
  const less = page.getByRole('button', { name: 'Spend a Fear' })
  await less.focus()
  await page.keyboard.press('Enter')
  await expect(less).toBeDisabled()
  await expect(less).toBeFocused()
})

test('each page of a campaign names its tab', async ({ page }) => {
  await openCampaign(page, { name: 'The Witherwild' })
  await expect(page).toHaveTitle('The Witherwild · Duality.town')
  await page.getByRole('link', { name: 'Notes' }).click()
  await expect(page).toHaveTitle('Notes · The Witherwild · Duality.town')
})

test('a search for adversaries is kept, and says where else there is a match', async ({ page }) => {
  await openCampaign(page)
  await page.getByRole('button', { name: 'Build the first encounter' }).click()
  // The page that opens takes the focus, not the top of the document.
  await expect.poll(() => lost(page)).toBe(false)
  const search = page.getByRole('searchbox', { name: 'Search adversaries' })
  await search.fill('dragon')
  await expect(page.getByText('No Tier 1 adversary matches “dragon”.')).toBeVisible()
  await page.getByRole('button', { name: /^Show \d+ in other tiers$/ }).click()
  await expect(search).toBeFocused()
  await expect(page).toHaveURL(/\?q=dragon&tier=any$/)
  await page.getByRole('link', { name: 'The fight' }).click()
  await page
    .getByRole('navigation', { name: 'Encounter' })
    .getByRole('link', { name: 'Add adversaries' })
    .click()
  await expect(search).toHaveValue('dragon')
})

test('the parts of a label stay apart when read or copied', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has the party on its own tab')
  await openCampaign(page, { party: [{ id: 'm1', name: 'Ana', level: 2, characterId: null }] })
  await expect(page.locator('.camp-who li')).toHaveText('Ana level 2')
})
