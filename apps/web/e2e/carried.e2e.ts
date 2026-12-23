import { expect, test } from '@playwright/test'
import { openSheet, toTab } from './_sheet'

/** Weapons carried on the Gear page: equipped at rest or for a Stress, and undone. */

const bard = {
  class: 'bard',
  subclass: 'wordsmith',
  ancestry: 'elf',
  community: 'loreborne',
  traits: { agility: 0, strength: -1, finesse: 1, instinct: 0, presence: 2, knowledge: 1 },
  primary: 'rapier',
  armor: 'leather-armor',
  experiences: ['Singer', 'Liar']
}

test('a second weapon is carried, equipped for a Stress, and taken back', async ({ page }) => {
  await openSheet(page, bard)
  const attack = (weapon: string) => page.getByRole('button', { name: `Attack with ${weapon}` })
  await toTab(page, 'Gear')
  await page.getByLabel('Carry another weapon').selectOption({ label: 'Longbow' })
  await page.getByRole('button', { name: 'Equip Longbow…' }).click()
  await page.getByRole('button', { name: 'Now: mark a Stress, equip Longbow' }).click()
  await expect(page.getByText(/Equipped Longbow · Marked a Stress/)).toBeVisible()
  await toTab(page, 'Play')
  await expect(attack('Longbow')).toBeVisible()
  await expect(attack('Rapier')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).last().click()
  await expect(attack('Rapier')).toBeVisible()
  await toTab(page, 'Gear')
  await expect(page.getByRole('button', { name: 'Equip Longbow…' })).toBeVisible()
})

test('a carried weapon’s note has the numbers it will have in hand', async ({ page }) => {
  // Reliable adds one to a Broadsword's attack rolls.
  await openSheet(page, { ...bard, carried: ['broadsword'] })
  await toTab(page, 'Gear')
  await page.getByRole('button', { name: 'Broadsword', exact: true }).click()
  await expect(page.locator('.tell-note')).toContainText('Melee, Agility +1')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Equip Broadsword…' }).click()
  await page.getByRole('button', { name: 'Now: mark a Stress, equip Broadsword' }).click()
  await toTab(page, 'Play')
  await expect(page.locator('.wp', { hasText: 'Broadsword' })).toContainText('Agility +1')
})

test('a Brawler puts a weapon away and fights barehanded again', async ({ page }) => {
  await openSheet(page, { ...bard, class: 'brawler', subclass: 'martial-artist' })
  await toTab(page, 'Gear')
  await page.getByRole('button', { name: 'Put away' }).click()
  await expect(page.getByRole('button', { name: 'Equip Rapier…' })).toBeVisible()
  await toTab(page, 'Play')
  await expect(page.getByRole('button', { name: /Attack with Brawler.s Strike/ })).toBeVisible()
})

test('the Story page shows what is still to answer, and the description once written', async ({
  page
}) => {
  await openSheet(page, { ...bard, description: 'Tall, in a moth-eaten cloak' })
  await page.goto(`${page.url()}story/`)
  const story = page.locator('.pane-on')
  await expect(story.getByText('Tall, in a moth-eaten cloak')).toBeVisible()
  await expect(story.getByRole('button', { name: /^Write/ })).toHaveCount(2)
  await story.getByRole('button', { name: 'Edit description' }).click()
  await expect(page.getByLabel(/What do they look like/)).toHaveValue('Tall, in a moth-eaten cloak')
})
