import { expect, test } from '@playwright/test'
import { openSheet, sheetWindow, toTab } from './_sheet'

/** The choices a feature, a form and the bag ask for, each made on the sheet. */

const base = {
  ancestry: 'human',
  community: 'loreborne',
  armor: 'gambeson-armor',
  traits: { agility: 1, strength: 2, finesse: 0, instinct: 1, presence: 0, knowledge: -1 },
  experiences: ['Sailor', 'Star reader'],
  primary: 'longsword',
  potion: 'health',
  classItem: 0,
  levels: []
}

test('a mutagen moves two traits and gives a benefit until it ends', async ({ page }) => {
  await openSheet(page, { ...base, class: 'blood-hunter', subclass: 'order-of-the-mutant' })
  await toTab(page, 'Features')
  await page.getByRole('button', { name: 'Drink a mutagen' }).click()
  const w = sheetWindow(page, 'Mutagens')
  await expect(w.getByRole('button', { name: 'Drink it' })).toBeDisabled()
  await w.getByRole('group', { name: '+1 to' }).getByRole('button', { name: 'Agility' }).click()
  const lower = w.getByRole('group', { name: '−1 to' })
  await expect(lower.getByRole('button', { name: 'Agility' })).toBeDisabled()
  await lower.getByRole('button', { name: 'Knowledge' }).click()
  await w.getByRole('button', { name: 'Choose Durable' }).click()
  await w.getByRole('button', { name: 'Drink it' }).click()
  await expect(page.getByText('Durable, Agility +1, Knowledge −1')).toBeVisible()
  await page.getByRole('button', { name: 'End the mutagen' }).click()
  await expect(page.getByText('Durable, Agility +1, Knowledge −1')).toHaveCount(0)
})

test('a Legendary Hybrid is made from two forms', async ({ page }) => {
  const level = { advancements: [], card: null }
  await openSheet(page, {
    ...base,
    class: 'druid',
    subclass: 'warden-of-the-elements',
    levels: [level, level, level, level]
  })
  await page.getByRole('button', { name: 'Transform', exact: true }).click()
  await page.getByRole('button', { name: /^Legendary Hybrid/ }).click()
  const pick = (group: RegExp, name: string) =>
    page.getByRole('group', { name: group }).getByRole('button', { name, exact: true }).click()
  await pick(/^Made of/, 'Pack Predator')
  await pick(/^Made of/, 'Winged Beast')
  for (const a of ['Attack', 'Sprint', 'Scare', 'Deceive']) await pick(/^Advantages/, a)
  await pick(/^Features/, 'Pack Hunting')
  await pick(/^Features/, 'Hollow Bones')
  await page.getByRole('button', { name: /^Transform: mark/ }).click()
  await expect(page.getByRole('button', { name: 'Change form' })).toBeVisible()
})

test('an item of the SRD goes into the bag from a list', async ({ page }) => {
  await openSheet(page, { ...base, class: 'bard', subclass: 'troubadour' })
  await toTab(page, 'Gear')
  await page.getByRole('button', { name: 'Choose from the SRD' }).click()
  const w = sheetWindow(page, 'Items')
  await w.getByRole('searchbox').fill('bedroll')
  await w.getByRole('button', { name: 'Add Premium Bedroll' }).click()
  await w.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByText('Premium Bedroll').first()).toBeVisible()
})

test('a community’s sayings are written on its own block', async ({ page }) => {
  await openSheet(page, {
    ...base,
    community: 'orderborne',
    class: 'sorcerer',
    subclass: 'elemental-origin'
  })
  await toTab(page, 'Features')
  await page.getByRole('textbox', { name: 'Saying or value 2' }).fill('Never leave a debt')
  await page.getByRole('button', { name: 'Lightning', exact: true }).click()
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Saying or value 2' })).toHaveValue(
    'Never leave a debt'
  )
  await expect(page.getByRole('button', { name: 'Lightning', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
})
