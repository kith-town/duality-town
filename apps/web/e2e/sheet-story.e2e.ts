import { expect, test } from '@playwright/test'
import { openSheet } from './_sheet'

const wizard = {
  class: 'wizard',
  subclass: 'school-of-war',
  ancestry: 'simiah',
  community: 'wanderborne',
  primary: 'greatstaff',
  name: 'Aglet',
  cards: ['book-of-ava', 'bolt-beacon'],
  background: ['', '', ''],
  play: { hp: 2 }
}

test('the story is written on the Story page, and kept', async ({ page }) => {
  await openSheet(page, wizard)
  await page.getByRole('link', { name: 'Story' }).first().click()
  const story = page.locator('#pane-story')
  await expect(story.getByRole('textbox')).toHaveCount(2)
  await story.getByRole('button', { name: 'Write description' }).click()
  await story.getByRole('textbox', { name: /What do they look like/ }).fill('Ink to the elbows.')
  await story.getByRole('button', { name: 'Done with description' }).click()
  await expect(story).toContainText('Ink to the elbows.')
  await page.reload()
  await expect(story).toContainText('Ink to the elbows.')
  await expect(story.getByRole('button', { name: 'Edit description' })).toBeVisible()
})

test('the bar after scrolling has the name, the pages and Edit', async ({ page, isMobile }) => {
  await openSheet(page, wizard)
  const pages = page.getByRole('navigation', { name: 'Pages', exact: true })
  await expect(pages).toHaveCount(0)
  await page.locator('#pane-features .pcard').last().scrollIntoViewIfNeeded()
  await page.mouse.wheel(0, 400)
  await expect(pages).toBeVisible()
  await expect(page.locator('.quickbar')).toContainText('Aglet')
  if (isMobile) {
    const more = await page.getByRole('button', { name: 'HP: one more' }).boundingBox()
    expect(Math.min(more?.width ?? 0, more?.height ?? 0)).toBeGreaterThanOrEqual(44)
  }
  await expect(pages.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', /\/build\//)
  await pages.getByRole('link', { name: 'Story' }).click()
  await expect(page).toHaveURL(/\/story\/$/)
  // It opens at its start: the tabs are on screen.
  await expect(page.locator('.sheet-tabs')).toBeInViewport()
})

test('a new session starts with no rolls in the log', async ({ page }) => {
  await openSheet(page, wizard)
  await page.evaluate(() =>
    sessionStorage.setItem(
      'duality.rolls.e2e-sheet',
      JSON.stringify([
        { id: 1, label: 'Agility', result: '14', detail: 'with Hope', tone: 'hope', sessions: {} }
      ])
    )
  )
  await page.goto('/build/c/e2e-sheet/log/')
  await expect(page.locator('#pane-log')).toContainText('Agility')
  await page.getByRole('button', { name: 'Rest', exact: true }).click()
  await page.getByRole('button', { name: /new session/i }).click()
  await expect(page.locator('#pane-log')).toContainText('No rolls yet this session.')
  // Pressed by mistake, Undo brings them back.
  await page.keyboard.press('Escape')
  await page.locator('.undo-toast').getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('#pane-log')).toContainText('Agility')
})
