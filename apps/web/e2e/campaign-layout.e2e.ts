import { expect, type Page, test } from '@playwright/test'
import { openCampaign } from './campaign'

/**
 * A campaign's page has the site's two halves, as every campaign page in the Kith Framework
 * family does: the dark one holds its name, Fear, the countdowns and who is in it, whatever tab is
 * open on the light one. On a phone it is a name line, the tabs and a row of counters, and the
 * countdowns are on Overview. Each tab is its own page address, and all that is done through Kith.town
 * has the last.
 */
/** How much Fear there is, on either shape of the page. */
const fearIs = (page: Page, n: number | string) =>
  expect(page.getByRole('region', { name: 'Fear' })).toContainText(new RegExp(`^\\D*${n}\\D`))

test('a campaign opens on Overview, and each tab is its own page', async ({ page }) => {
  await openCampaign(page)
  await expect(page).toHaveURL(/\/campaigns\/g\/[^/]+\/$/)
  const tabs = page.getByRole('navigation', { name: 'Campaign' })
  await expect(tabs.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('button', { name: 'Build the first encounter' })).toBeVisible()

  await tabs.getByRole('link', { name: 'Party' }).click()
  await expect(page).toHaveURL(/\/party\/$/)
  await expect(tabs.getByRole('link', { name: 'Party' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('textbox', { name: 'PC name' })).toBeVisible()

  await tabs.getByRole('link', { name: 'Notes' }).click()
  await expect(page.getByRole('textbox', { name: 'Campaign notes' })).toBeVisible()

  await tabs.getByRole('link', { name: 'Prep' }).click()
  await expect(page.getByRole('heading', { name: 'NPCs' })).toBeVisible()

  await expect(tabs.getByRole('link').last()).toHaveText('Kith.town')
  await tabs.getByRole('link', { name: 'Kith.town' }).click()
  await expect(page).toHaveURL(/\/kith\/$/)
  await expect(page.getByText('Powered by')).toHaveCount(0)
})

test('Fear, the countdowns and the tabs hold still on every tab', async ({ page, isMobile }) => {
  await openCampaign(page)
  const countdowns = page.getByRole('region', { name: 'Countdowns' })
  await countdowns.getByRole('button', { name: 'New countdown' }).click()
  await countdowns.getByRole('textbox', { name: 'Countdown name' }).fill('The bridge burns')
  await countdowns.getByRole('button', { name: 'Add', exact: true }).click()
  await countdowns.getByRole('button', { name: 'Take one off The bridge burns' }).click()
  await expect(countdowns.getByTitle('3 left of 4')).toBeVisible()
  await countdowns.getByRole('button', { name: 'Put one back on The bridge burns' }).click()
  await expect(countdowns.getByTitle('4 left of 4')).toBeVisible()
  await page.getByRole('button', { name: 'Gain a Fear' }).click()
  await fearIs(page, 1)

  const tabs = page.getByRole('navigation', { name: 'Campaign' })
  const place = () => tabs.evaluate(el => el.getBoundingClientRect().top + window.scrollY)
  const before = await place()
  for (const name of ['Party', 'Prep', 'Wiki', 'Safety', 'Notes', 'Kith.town']) {
    await tabs.getByRole('link', { name }).click()
    await expect(tabs.getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
    await fearIs(page, 1)
    await expect(countdowns.getByTitle('4 left of 4')).toBeVisible({ visible: !isMobile })
    expect(await place()).toBe(before)
  }
})

test('a rest gives the GM its Fear, whatever tab is open', async ({ page, isMobile }) => {
  await openCampaign(page, { fear: 2 })
  const tabs = page.getByRole('navigation', { name: 'Campaign' })
  await tabs.getByRole('link', { name: 'Notes' }).click()
  if (isMobile) await page.getByRole('button', { name: 'Rest', exact: true }).click()
  const rests = page.getByRole('region', { name: 'Rests' })
  await rests.getByRole('button', { name: 'Short 1d4' }).click()
  const said = rests.getByRole('status')
  await expect(said).toHaveText(/^Short rest: 1d4 rolled [1-4]\. Fear is [3-6]\.$/)
  const fear = (await said.textContent())?.match(/Fear is (\d)/)?.[1]
  await fearIs(page, fear ?? '')
  // What it rolled goes once the Fear it says there is has changed.
  await page.getByRole('button', { name: 'Spend a Fear' }).click()
  await expect(said).toBeEmpty()
})

test('a countdown that loops is marked as it comes round, until it moves on', async ({ page }) => {
  await openCampaign(page, {
    countdowns: [
      { id: 'k', name: 'The tide', kind: 'standard', start: 2, value: 1, loop: true, triggered: 0 }
    ]
  })
  const tide = page
    .getByRole('region', { name: 'Countdowns' })
    .getByRole('listitem')
    .filter({ hasText: 'The tide' })
  const off = tide.getByRole('button', { name: 'Take one off The tide' })
  for (let round = 0; round < 2; round++) {
    await expect(tide.getByTitle('1 left of 2')).toBeVisible()
    await expect(tide.locator('.pips .on')).toHaveCount(1)
    await expect(tide).not.toHaveClass(/rang/)
    await off.click()
    await expect(tide.locator('.pips .on')).toHaveCount(2)
    await expect(tide).toHaveClass(/rang/)
    await off.click()
  }
  await expect(tide).not.toHaveClass(/rang/)
})

test('a player whose character is not read yet shows as the campaign last had them', async ({
  page,
  isMobile
}) => {
  await openCampaign(page, {
    party: [{ id: 'seat-a', name: 'Petra', level: 3, characterId: null, seat: 'a' }]
  })
  // A phone has them on the Party tab alone.
  if (!isMobile) await expect(page.locator('.camp-who li')).toHaveText('Petra level 3')
  await page
    .getByRole('navigation', { name: 'Campaign' })
    .getByRole('link', { name: 'Party' })
    .click()
  await expect(page.getByRole('article').filter({ hasText: 'Petra' })).toContainText('Level 3')
})

test('Enter is done with a name, but not with a word still being put together', async ({
  page
}) => {
  await openCampaign(page, { name: 'The Witherwild' })
  await page.getByRole('button', { name: 'Edit name and pitch' }).click()
  const name = page.getByRole('textbox', { name: 'Campaign name' })
  await name.fill('みち')
  await name.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await expect(name).toBeFocused()
  await name.press('Enter')
  await expect(name).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1, name: 'みち' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit name and pitch' })).toBeFocused()
})

test('the tabs fit any window and never touch, however many each one counts', async ({ page }) => {
  await openCampaign(page)
  const tabs = page.getByRole('navigation', { name: 'Campaign' })
  await expect(tabs).toBeVisible()
  await tabs.evaluate(el => {
    for (const count of el.querySelectorAll('small')) count.textContent = '24'
  })
  for (const width of [320, 360, 390, 410, 480, 540, 700, 960, 1024, 1100, 1280]) {
    await page.setViewportSize({ width, height: 700 })
    // The tabs move from one shape of the page to the other after the window has changed.
    await expect(async () => {
      const { over, gaps } = await tabs.evaluate(el => {
        const at = [...el.children].map(tab => tab.getBoundingClientRect())
        return {
          over: el.scrollWidth - el.clientWidth,
          gaps: at.slice(1).map((tab, i) => tab.left - (at[i]?.right ?? 0))
        }
      })
      expect(over, `${width}px`).toBe(0)
      expect(Math.min(...gaps), `${width}px`).toBeGreaterThan(6)
    }).toPass({ timeout: 3000 })
  }
})
