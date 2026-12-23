import { expect, type Page, test } from '@playwright/test'

/** Finding a rule, a card or a stat block: search, the lists' filters, and the way back. */

const count = (page: Page) => page.locator('[data-count]')
const filter = (page: Page) => page.locator('[data-filter]')

test('search finds a rule by the words people use, and a miss leads to the rules', async ({
  page
}) => {
  await page.goto('/about/')
  const box = page.getByRole('combobox', { name: 'Search the SRD' })
  // The button is drawn with the page and works once its script has loaded.
  await expect(async () => {
    await page.locator('.search-button').click({ timeout: 1000 })
    await expect(box).toBeVisible({ timeout: 1000 })
  }).toPass()
  await box.fill('short rest')
  await expect(page.getByRole('option').first()).toContainText('Rules · Downtime')
  await box.fill('xyzzyq')
  await expect(page.getByText('No rule, card or stat block has that name.')).toBeVisible()
  await page.getByRole('link', { name: 'Browse all rules' }).click()
  await expect(page).toHaveURL(/\/rules\/$/)
})

test('a mistyped address offers each place once', async ({ page }) => {
  await page.goto('/rules/downtme/')
  const links = page.locator('.did-you-mean li a')
  await expect(links.first()).toHaveText('Downtime')
  const places = await links.evaluateAll(all => all.map(a => a.getAttribute('href')))
  expect(new Set(places).size).toBe(places.length)
})

test('a list finds what an entry does, and says how many', async ({ page }) => {
  await page.goto('/consumables/')
  await expect(count(page)).toHaveText(/^\d+ in the SRD$/)
  await filter(page).fill('hit points')
  await expect(count(page)).toHaveText(/^\d+ of \d+$/)
  await expect(page.locator('.view-rows [data-name]:visible').first()).toContainText(/hit points/i)
  // A domain card's table row holds an excerpt; the whole card is searched.
  await page.goto('/domain-cards/')
  await filter(page).fill('restrained')
  await expect(count(page)).toHaveText(/^[1-9]\d* of 210$/)
  await expect(page.locator('[data-empty]')).toBeHidden()
  // A domain's name finds its cards.
  await filter(page).fill('arcana')
  await expect(count(page)).toHaveText('21 of 210')
  // What every card says (its tick box, its licence line) finds none of them.
  await filter(page).fill('compatible')
  await expect(count(page)).toHaveText('0 of 210')
  for (const [list, word] of [
    ['environments', 'impulses'],
    ['subclasses', 'play it'],
    ['consumables', 'd60']
  ]) {
    await page.goto(`/${list}/`)
    await filter(page).fill(word ?? '')
    await expect(count(page)).toHaveText(/^0 of/)
  }
})

test('a filter is kept by a reload and by the way back from an entry', async ({ page }) => {
  await page.goto('/adversaries/')
  await page.getByRole('button', { name: '2', exact: true }).click()
  await filter(page).fill('undead')
  const says = await count(page).textContent()
  await expect(page).toHaveURL(/\/adversaries\/\?q=undead&tier=2$/)
  await page.reload()
  await expect(filter(page)).toHaveValue('undead')
  await expect(page.getByRole('button', { name: '2', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(count(page)).toHaveText(says ?? '')
  await page.locator('.view-rows [data-name]:visible td.name a').first().click()
  await expect(page.locator('.crumbs')).toBeVisible()
  await page.locator('.crumbs a').last().click()
  await expect(page).toHaveURL(/\?q=undead&tier=2$/)
  await expect(count(page)).toHaveText(says ?? '')
})

test('weapons open on a phone as cards, one tier at a time', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a wide screen fits the table')
  await page.goto('/weapons/')
  await expect(page.locator('.ref-grid').first()).toBeVisible()
  const one = page.getByRole('button', { name: '1', exact: true })
  await expect(one).toHaveAttribute('aria-pressed', 'true')
  await expect(count(page)).toHaveText(/^\d+ of \d+$/)
  // Typing looks in every tier.
  await filter(page).fill('legendary longbow')
  await expect(count(page)).toHaveText(/^1 of/)
  await filter(page).fill('')
  await expect(one).toHaveAttribute('aria-pressed', 'true')
  // Another chip keeps the tier with it, on a reload too.
  const agility = page.getByRole('button', { name: 'Agility', exact: true })
  await agility.click()
  const says = (await count(page).textContent()) ?? ''
  await page.reload()
  await expect(count(page)).toHaveText(says)
  await agility.click()
  // Every tier, once asked for, is kept.
  await one.click()
  await expect(count(page)).toHaveText(/in the SRD$/)
  await page.reload()
  await expect(count(page)).toHaveText(/in the SRD$/)
  // A link to a tier's heading lands on it.
  await page.goto('/weapons/#secondary-3')
  await expect(page.locator('#secondary-3')).toBeInViewport()
  await expect(page.locator('.site-header')).not.toBeInViewport()
  // The Table shows them all; back in Cards, a tier again.
  await page.goto('/armor/')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await expect(count(page)).toHaveText(/in the SRD$/)
  await page.getByRole('button', { name: 'Cards', exact: true }).click()
  await expect(one).toHaveAttribute('aria-pressed', 'true')
})

test('the header comes back on the way up a long rule', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a phone only')
  await page.goto('/rules/making-moves-taking-action/')
  const header = page.locator('.site-header')
  await page.evaluate(() => window.scrollTo({ top: 3000, behavior: 'instant' }))
  await expect(header).not.toBeInViewport()
  await page.evaluate(() => window.scrollTo({ top: 2900, behavior: 'instant' }))
  await expect(header).toBeInViewport()
  await page.evaluate(() => window.scrollTo({ top: 3000, behavior: 'instant' }))
  await expect(header).not.toBeInViewport()
  // A heading search opens further up the same page is not covered by it.
  await expect(async () => {
    await page.evaluate(() => window.scrollTo({ top: 6000, behavior: 'instant' }))
    await page.evaluate(() => window.scrollTo({ top: 5900, behavior: 'instant' }))
    await page.locator('.search-button').click({ timeout: 1000 })
    await page.getByRole('combobox', { name: 'Search the SRD' }).fill('action rolls')
    await page.getByRole('option').first().click({ timeout: 1000 })
    await expect(page.locator('#action-rolls')).toBeInViewport({ timeout: 2000 })
  }).toPass()
  await expect(header).not.toBeInViewport()
})
