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
  await expect(page.getByText('Nothing found for “xyzzyq”. Check the spelling.')).toBeVisible()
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

test('a filter is kept by a reload and by the way back from an entry', async ({
  page,
  isMobile
}) => {
  await page.goto('/adversaries/')
  if (isMobile) await page.getByRole('button', { name: 'Filters', exact: true }).click()
  await page.getByRole('button', { name: '2', exact: true }).click()
  await filter(page).fill('undead')
  const says = await count(page).textContent()
  await expect(page).toHaveURL(/\/adversaries\/\?q=undead&tier=2$/)
  await page.reload()
  await expect(filter(page)).toHaveValue('undead')
  await expect(page.locator('[data-facet-key="tier"] [data-facet-value="2"]')).toHaveAttribute(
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
  await expect(page.locator('#primary-1 .ref-grid')).toBeVisible()
  await expect(page.locator('#primary-2 .ref-grid')).toBeHidden()
  await expect(count(page)).toHaveText('315 in the SRD')
  const second = page.getByRole('button', { name: 'Primary, tier 2 70 weapons' })
  await second.click()
  await expect(page.locator('#primary-2 .ref-grid')).toBeVisible()
  // Closed from deep inside it, by the heading that stays in view, the page stays with it.
  await page.evaluate(() => window.scrollBy({ top: 4000, behavior: 'instant' }))
  await second.click()
  await expect(page.locator('#primary-2 .ref-grid')).toBeHidden()
  await expect(second).toBeInViewport()
  // Typing looks in every tier, and opens the one it finds something in.
  await filter(page).fill('legendary longbow')
  await expect(count(page)).toHaveText(/^1 of/)
  await expect(page.locator('#primary-4 .ref-grid')).toBeVisible()
  await filter(page).fill('')
  await expect(page.locator('#primary-4 .ref-grid')).toBeHidden()
  // A link to a tier's heading opens it and lands on it.
  await page.goto('/weapons/#secondary-3')
  await expect(page.locator('#secondary-3 .ref-grid')).toBeVisible()
  await expect(page.locator('#secondary-3')).toBeInViewport()
  await expect(page.locator('.site-header')).not.toBeInViewport()
})

test('a phone keeps a list’s chips behind a button that counts them', async ({
  page,
  isMobile
}) => {
  test.skip(!isMobile, 'a wide screen shows them')
  await page.goto('/adversaries/')
  const chip = page.getByRole('button', { name: 'Bruiser', exact: true })
  await expect(chip).toBeHidden()
  await page.getByRole('button', { name: 'Filters', exact: true }).click()
  await chip.click()
  await expect(page.getByRole('button', { name: 'Filters (1)' })).toBeVisible()
  await page.getByRole('button', { name: 'Clear all' }).click()
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeFocused()
  await expect(page.locator('[data-count-too]')).toHaveText('264 adversaries')
})

test('words, a chip’s name and a slip each find a weapon', async ({ page }) => {
  await page.goto('/weapons/?view=table')
  const first = page.locator('.view-rows [data-name]:not([hidden]) td.name').first()
  await filter(page).fill('tier 2 two handed bow')
  await expect(first).toHaveText(/bow/i)
  await expect(
    page.locator('.view-rows [data-name]:not([hidden]):not([data-f*="tier:2"])')
  ).toHaveCount(0)
  await filter(page).fill('longsowrd')
  await expect(first).toHaveText(/longsword/i)
  await filter(page).fill('zzzz')
  await expect(page.getByRole('heading', { name: 'No weapons match' })).toBeVisible()
  await page.locator('[data-empty]').getByRole('button', { name: 'Clear all' }).click()
  await expect(filter(page)).toHaveValue('')
  await expect(count(page)).toHaveText('315 in the SRD')
})

test('a change of filter starts at the top, and a change of view keeps the place', async ({
  page,
  isMobile
}) => {
  test.skip(isMobile, 'the filter goes by with the page')
  await page.goto('/domain-cards/')
  const row = page.locator('.view-rows [data-slug="battle-cry"]')
  await row.evaluate(el => {
    window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 88, behavior: 'instant' })
  })
  await page.getByRole('button', { name: 'Cards', exact: true }).click()
  await expect(page.locator('.view-cards [data-slug="battle-cry"]')).toBeInViewport()
  await page.getByRole('button', { name: 'Codex', exact: true }).click()
  await expect(page.locator('#codex .group-head')).toBeInViewport()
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
