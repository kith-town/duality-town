import { expect, type Page, test } from '@playwright/test'
import { openCampaign, savedCampaign } from './campaign'

/** Deleting asks in a dialog: the row holds still, and a double press never deletes. */
async function newCharacter(page: Page): Promise<void> {
  await page.goto('/build/')
  await page.getByRole('button', { name: 'New character' }).first().click()
  await expect(page).toHaveURL(/\/c\/\w+\//)
  await page.goto('/build/')
}
for (const { what, start, card } of [
  { what: 'campaign', start: savedCampaign, card: '.camp-card' },
  { what: 'character', start: newCharacter, card: '.roster li' }
]) {
  test(`deleting a ${what} asks first, in place`, async ({ page }) => {
    await start(page)

    const cards = page.locator(card)
    await expect(cards).toHaveCount(1)
    const exportButton = cards.getByRole('button', { name: 'Export' })
    // With a mouse they show for the card under it.
    await cards.hover()
    await expect(exportButton).toHaveCSS('opacity', '1')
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
  await openCampaign(page)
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
