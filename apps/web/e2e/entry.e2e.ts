import { expect, type Page, test } from '@playwright/test'

/** An entry's page: what is short is on the dark half, what you read or use on the light one. */

/** Shown on the dark half, once: what goes with an entry is drawn both beside and after its rules. */
const onSide = async (page: Page, ...said: string[]) => {
  for (const words of said)
    await expect(
      page.locator('.half-dark').getByText(words, { exact: true }).filter({ visible: true }),
      words
    ).toHaveCount(1)
}
const rules = (page: Page) => page.locator('.half-light')

test('what is said of an entry in a line is on the dark half', async ({ page }) => {
  await page.goto('/classes/bard/')
  await onSide(page, 'Evasion', 'Class items', 'Hope feature')
  await expect(rules(page)).toContainText('Class features')
  await expect(rules(page)).toContainText('Background questions')
  await expect(rules(page)).toContainText('Connections')

  // Gear is chosen by its numbers, so they lead the light half, over others to compare.
  await page.goto('/weapons/longsword/')
  await expect(rules(page).locator('.figures')).toContainText('Physical damage')
  await expect(rules(page).getByRole('heading')).toHaveText('More tier 1 primary weapons')

  await page.goto('/adversaries/acid-burrower/')
  await onSide(page, 'Motives & Tactics', 'Experience', 'More tier 1 adversaries')
  await expect(rules(page).getByRole('heading').first()).toHaveText('Claws')
})

test('in a narrow window an entry has its numbers first, then its rules, then its questions', async ({
  page,
  isMobile
}) => {
  test.skip(!isMobile, 'a wide window has the halves side by side')
  await page.goto('/classes/bard/')
  const top = async (words: string) =>
    (await page.getByText(words, { exact: true }).filter({ visible: true }).boundingBox())?.y ?? 0
  expect(await top('Class features')).toBeGreaterThan(await top('Evasion'))
  expect(await top('Connections')).toBeGreaterThan(await top('Wordsmith'))
  // Tab goes through them as they show.
  const main = page.getByRole('main')
  await main.getByRole('link', { name: 'Build a Bard' }).focus()
  for (const name of ['Troubadour', 'Wordsmith', /Official character sheets/]) {
    await page.keyboard.press('Tab')
    await expect(main.getByRole('link', { name })).toBeFocused()
  }
})

test('a card on another site goes on working, though no page offers one', async ({
  page,
  request
}) => {
  await page.goto('/classes/bard/')
  await expect(page.getByRole('main')).not.toContainText('Embed')
  const oembed = await page.locator('link[type="application/json+oembed"]').getAttribute('href')
  const answer = await request.get(new URL(oembed ?? '').pathname)
  expect((await answer.json()).html).toContain('/embed/classes/bard/')
  await page.goto('/embed/classes/bard/')
  await expect(page.getByRole('heading', { name: 'Bard' })).toBeVisible()
})
