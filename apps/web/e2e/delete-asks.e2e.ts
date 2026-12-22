import { expect, test } from '@playwright/test'

/** Deleting asks in a dialog: the row holds still, and a double press never deletes. */
for (const { what, path, start, card } of [
  {
    what: 'campaign',
    path: '/campaigns/',
    start: 'Start a campaign',
    card: '.camp-card'
  },
  { what: 'character', path: '/build/', start: 'Start a character', card: '.roster li' }
]) {
  test(`deleting a ${what} asks first, in place`, async ({ page }) => {
    await page.goto(path)
    await page.getByRole('button', { name: start }).first().click()
    await expect(page).toHaveURL(/\/(c|g)\/\w+\//)
    await page.goto(path)

    const cards = page.locator(card)
    await expect(cards).toHaveCount(1)
    const exportButton = cards.getByRole('button', { name: 'Export' })
    const before = await exportButton.boundingBox()
    await cards.getByRole('button', { name: 'Delete' }).dblclick()
    const question = page.locator('st-confirm')
    await expect(question.getByRole('button', { name: 'Delete' })).toBeVisible()
    await expect(cards).toHaveCount(1)
    expect(await exportButton.boundingBox()).toEqual(before)

    await expect(async () => {
      await question.getByRole('button', { name: 'Delete' }).click({ timeout: 500 })
      await expect(cards).toHaveCount(0, { timeout: 500 })
    }).toPass()
  })
}

test('leaving the page takes its question with it', async ({ page }) => {
  await page.goto('/campaigns/')
  await page.getByRole('button', { name: 'Start a campaign' }).first().click()
  await expect(page).toHaveURL(/\/g\/\w+\//)
  await page.evaluate(() => history.pushState(null, '', '/campaigns/'))
  await page.evaluate(() => dispatchEvent(new Event('dt:navigate')))
  await page.locator('.camp-card').getByRole('button', { name: 'Delete' }).click()
  await expect(page.locator('st-confirm')).toHaveCount(1)
  await page.goBack()
  await expect(page.locator('st-confirm')).toHaveCount(0)
  await expect(page.locator('.camp-card')).toHaveCount(0)
  await page.goForward()
  await expect(page.locator('.camp-card')).toHaveCount(1)
})
