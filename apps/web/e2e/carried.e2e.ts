import { expect, test } from '@playwright/test'
import { openSheet } from './_sheet'

/** Inventory Weapons: carried in the gear, equipped into the top, equipped at rest or for a Stress, and undone. */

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
  const gear = page.locator('#pane-gear, .grp-weapons')
  await gear.getByLabel('Carry another weapon').selectOption({ label: 'Longbow' })
  await gear.getByRole('button', { name: 'Equip Longbow…' }).click()
  await gear.getByRole('button', { name: 'Now: mark a Stress, equip Longbow' }).click()
  await expect(gear.getByRole('button', { name: 'Roll Longbow attack' })).toBeVisible()
  await expect(gear.getByRole('button', { name: 'Roll Rapier attack' })).toHaveCount(0)
  await expect(page.getByText(/Equipped Longbow · Marked a Stress/)).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).last().click()
  await expect(gear.getByRole('button', { name: 'Roll Rapier attack' })).toBeVisible()
  await expect(gear.getByRole('button', { name: 'Equip Longbow…' })).toBeVisible()
})

test('a Brawler puts a weapon away and fights barehanded again', async ({ page }) => {
  await openSheet(page, { ...bard, class: 'brawler', subclass: 'martial-artist' })
  const gear = page.locator('#pane-gear, .grp-weapons')
  await gear.getByRole('button', { name: 'Show the full card' }).first().click()
  await gear.getByRole('button', { name: 'Put away' }).click()
  await expect(gear.getByRole('button', { name: /Roll Brawler.s Strike attack/ })).toBeVisible()
  await expect(gear.getByRole('button', { name: 'Equip Rapier…' })).toBeVisible()
})

test('the Story page shows what is still to answer, and the description once written', async ({
  page
}) => {
  await openSheet(page, { ...bard, description: 'Tall, in a moth-eaten cloak' })
  await page.goto(`${page.url()}story/`)
  const story = page.locator('#pane-story')
  await expect(story.getByText('Tall, in a moth-eaten cloak')).toBeVisible()
  await expect(story.getByRole('link', { name: 'Answer in the Builder' })).toHaveCount(2)
  await story.getByRole('link', { name: 'Answer in the Builder' }).first().click()
  await expect(page.getByLabel(/What do they look like/)).toHaveValue('Tall, in a moth-eaten cloak')
})
