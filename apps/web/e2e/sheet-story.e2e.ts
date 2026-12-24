import { expect, test } from '@playwright/test'
import { openSheet, toTab } from './_sheet'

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
  await toTab(page, 'Story')
  const story = page.locator('.story-told')
  await expect(story.getByRole('textbox')).toHaveCount(0)
  await story.getByRole('button', { name: 'Write description' }).click()
  await story.getByRole('textbox', { name: /What do they look like/ }).fill('Ink to the elbows.')
  await story.getByRole('button', { name: 'Done with description' }).click()
  await expect(story).toContainText('Ink to the elbows.')
  await page.reload()
  await expect(story).toContainText('Ink to the elbows.')
  await expect(story.getByRole('button', { name: 'Edit description' })).toBeVisible()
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
  await expect(page.getByRole('region', { name: 'Log' })).toContainText('Agility')
  // A phone has Rest on Play.
  await toTab(page, 'Play')
  await page.getByRole('button', { name: 'Rest', exact: true }).click()
  await page.getByRole('button', { name: /new session/i }).click()
  await page.keyboard.press('Escape')
  await toTab(page, 'Log')
  await expect(page.getByRole('region', { name: 'Log' })).toContainText('No rolls yet.')
  // Pressed by mistake, Undo brings them back.
  await page.locator('.fab-undo').click()
  await expect(page.getByRole('region', { name: 'Log' })).toContainText('Agility')
})
