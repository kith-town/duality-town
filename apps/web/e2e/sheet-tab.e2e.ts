import { expect, test } from '@playwright/test'
import { openSheet } from './_sheet'

const wizard = {
  class: 'wizard',
  subclass: 'school-of-war',
  ancestry: 'simiah',
  community: 'wanderborne',
  primary: 'greatstaff',
  armor: 'leather-armor',
  name: 'Aglet',
  cards: ['book-of-ava', 'bolt-beacon'],
  play: { hp: 2 }
}

test('a feature the numbers already hold starts as one line that says where', async ({ page }) => {
  await openSheet(page, wizard)
  const nimble = page.locator('.pcard.ability', { hasText: 'Nimble' })
  await expect(nimble).toContainText('Counted in Evasion')
  await expect(nimble.locator('.pcard-body')).toHaveCount(0)
  await nimble.getByRole('button', { name: 'Show the full card' }).click()
  await expect(nimble).toContainText('permanent +1 bonus')
  // One that does something else as well stays open.
  await expect(
    page.locator('.pcard.ability', { hasText: 'Natural Climber' }).locator('.pcard-body')
  ).toBeVisible()
})

test('a folded card keeps its Cast, and a grimoire the names of its spells', async ({ page }) => {
  await openSheet(page, wizard)
  const book = page.locator('.pcard', { hasText: 'Book of Ava' })
  await book.locator('.pcard-fold').click()
  await expect(book).toContainText('Power Push, Tava’s Armor, Ice Spike')
  await expect(book.getByRole('button', { name: /^Cast/ })).toBeVisible()
})

test('potions come first in the Inventory, and say what they do', async ({ page }) => {
  await openSheet(page, {
    ...wizard,
    play: { hp: 2, inventory: [{ name: 'Minor Health Potion', note: '', qty: 2 }] }
  })
  const first = page.locator('#pane-gear > :first-child')
  await expect(first).toContainText('Inventory')
  await expect(first).toContainText('Clear 1d4 Hit Points')
  const line = first.getByRole('button', { name: 'Edit Minor Health Potion' })
  await expect(line).toContainText('×2')
  await first.getByRole('button', { name: 'Use Minor Health Potion' }).last().click()
  await expect(line).not.toContainText('×2')
})

test('a reader opens and folds the cards of someone else’s sheet', async ({ page }) => {
  await page.route('**/api/sheets/theirs/', r =>
    r.fulfill({
      json: { id: 'theirs', version: 1, updatedAt: 1, ...wizard }
    })
  )
  await page.goto('/build/c/theirs/')
  await expect(page.locator('st-sheet.readonly')).toBeVisible()
  const nimble = page.locator('.pcard.ability', { hasText: 'Nimble' })
  await nimble.getByRole('button', { name: 'Show the full card' }).click()
  await expect(nimble).toContainText('permanent +1 bonus')
  const fold = nimble.getByRole('button', { name: 'Show the short card' })
  await fold.focus()
  await page.keyboard.press('Enter')
  await expect(nimble).not.toContainText('permanent +1 bonus')
  // Reading changes nothing: the marks stay locked.
  await expect(page.getByRole('button', { name: 'Hope 3' })).toBeDisabled()
})

test('what is half typed in the gear stays when the columns change', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has one column')
  await openSheet(page, wizard)
  const add = page.getByRole('textbox', { name: 'Add an item' })
  await add.fill('Bone whistle')
  await page.setViewportSize({ width: 600, height: 900 })
  await expect(page.locator('.stacks')).toHaveCount(0)
  await expect(add).toHaveValue('Bone whistle')
})
