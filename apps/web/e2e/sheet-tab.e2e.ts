import { expect, type Page, test } from '@playwright/test'
import { openSheet, toTab } from './_sheet'

/** What the sheet's pages say, and what waits in a note until it is asked for. */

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

const note = (page: Page) => page.locator('.tell-note')

test('a feature the numbers already hold is a line that says where, with its rule in a note', async ({
  page
}) => {
  await openSheet(page, wizard)
  await toTab(page, 'Features')
  const counted = page.locator('.counted')
  await expect(counted).toContainText('Nimble (Evasion)')
  const blocks = page.locator('.blk').filter({ visible: true })
  await expect(blocks.filter({ hasText: 'permanent +1 bonus' })).toHaveCount(0)
  await counted.getByRole('button', { name: 'Nimble' }).click()
  await expect(note(page)).toContainText('permanent +1 bonus')
  // One that does something else as well has a block of its own.
  await expect(blocks.filter({ hasText: 'Natural Climber' })).toHaveCount(1)
})

test('every domain card is there in full, in the vault as in the loadout', async ({ page }) => {
  await openSheet(page, { ...wizard, play: { hp: 2, vault: ['bolt-beacon'] } })
  const loadout = page.locator('[data-deck="loadout"] .blk')
  await expect(loadout).toHaveCount(1)
  await expect(loadout).toContainText('summon a large ice spike')
  await expect(loadout.getByRole('button', { name: 'Cast Book of Ava' })).toBeVisible()
  const vault = page.locator('[data-deck="vault"] .blk')
  await expect(vault).toHaveCount(1)
  await expect(vault).toContainText('a bolt of shimmering light')
  // What a card costs to use shows where it can be used.
  await expect(loadout.getByRole('list', { name: 'Costs' })).toHaveText('Tava’s Armor: 1 Hope')
  await expect(vault.getByRole('list', { name: 'Costs' })).toHaveCount(0)
  await expect(vault.getByRole('button', { name: 'Swap in at a rest' })).toBeVisible()
})

test('a name opens a note with its small print, by mouse, finger or keyboard', async ({
  page,
  isMobile
}) => {
  await openSheet(page, wizard)
  const card = page.getByRole('button', { name: 'Bolt Beacon', exact: true })
  await expect(page.locator('.halves')).not.toContainText('SRD page')
  await card.click()
  await expect(note(page)).toContainText('Level 1 Splendor spell')
  await expect(note(page).getByRole('link', { name: 'SRD page 221' })).toHaveAttribute(
    'href',
    '/domain-cards/bolt-beacon/'
  )
  // The sum behind a number, one note at a time.
  await page.getByRole('button', { name: 'Evasion 12', exact: true }).click()
  await expect(note(page)).toHaveCount(1)
  await expect(note(page)).toContainText('11 Wizard')
  await expect(note(page)).toContainText('+1 Nimble')
  // The Proficiency's gold is around the whole damage, never a part of it.
  await expect(page.locator('.wp-damage .prof')).toHaveText('1d6')
  await page.getByRole('button', { name: 'Greatstaff: 1d6 damage' }).click()
  await expect(note(page)).toHaveCount(1)
  await expect(note(page)).toContainText('Proficiency × d6')
  await expect(note(page)).toContainText('1 Proficiency')
  await page.keyboard.press('Escape')
  await expect(note(page)).toHaveCount(0)
  if (isMobile) return
  await card.hover()
  await expect(note(page)).toContainText('Level 1 Splendor spell')
  await page.mouse.move(2, 2)
  await expect(note(page)).toHaveCount(0)
  await card.focus()
  await page.keyboard.press('Enter')
  await expect(note(page)).toBeVisible()
  // The keyboard goes on into the note, and Escape brings it back to the name.
  await page.keyboard.press('Tab')
  await expect(note(page).getByRole('link', { name: 'SRD page 221' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(note(page)).toHaveCount(0)
  await expect(card).toBeFocused()
})

test('potions come first in the bag, and say what they do', async ({ page }) => {
  await openSheet(page, {
    ...wizard,
    play: {
      hp: 2,
      inventory: [
        { name: 'Bone whistle', note: '', qty: 1 },
        { name: 'Minor Health Potion', note: '', qty: 2 }
      ]
    }
  })
  await toTab(page, 'Gear')
  const bag = page.getByRole('region', { name: 'Carrying' })
  const line = bag.getByRole('button', { name: 'Edit Minor Health Potion' })
  await expect(line).toContainText('Clear 1d4 Hit Points')
  await expect(line).toContainText('×2')
  const whistle = await bag.getByRole('button', { name: 'Edit Bone whistle' }).boundingBox()
  expect((await line.boundingBox())?.y).toBeLessThan(whistle?.y ?? 0)
  await bag.getByRole('button', { name: 'Use Minor Health Potion' }).last().click()
  await expect(line).not.toContainText('×2')
})

test('a reader opens the notes of someone else’s sheet, and marks nothing', async ({ page }) => {
  await page.route('**/api/sheets/theirs/', r =>
    r.fulfill({
      json: { id: 'theirs', version: 1, updatedAt: 1, ...wizard }
    })
  )
  await page.goto('/build/c/theirs/')
  await expect(page.locator('.halves.readonly')).toBeVisible()
  await page.getByRole('button', { name: 'Knowledge not set, Spellcast' }).click()
  await expect(note(page)).toContainText('Not set yet.')
  await expect(page.getByRole('button', { name: 'Hope 3' })).toBeDisabled()
  await expect(page.getByRole('button', { name: /^Attack/ })).toHaveCount(0)
})

test('what is half typed in the bag stays when the window changes', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has one width')
  await openSheet(page, wizard)
  await toTab(page, 'Gear')
  const add = page.getByRole('textbox', { name: 'Add an item' })
  await add.fill('Bone whistle')
  await page.setViewportSize({ width: 600, height: 900 })
  await expect(add).toHaveValue('Bone whistle')
})
