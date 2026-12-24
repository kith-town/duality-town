import { expect, test } from '@playwright/test'
import { marks, openSheet } from './_sheet'

const traits = { agility: 0, strength: 2, finesse: 0, instinct: 1, presence: 1, knowledge: -1 }
const guardian = {
  class: 'guardian',
  subclass: 'stalwart',
  traits,
  armor: 'chainmail-armor',
  primary: 'battleaxe',
  cards: ['get-back-up'],
  play: { counters: { 'class:Unstoppable': 2 } }
}

test('a hit asks under the marks, and what is picked changes what the answers mark', async ({
  page
}) => {
  await openSheet(page, guardian)
  const place = () =>
    marks(page, 'Stress').evaluate(el => el.getBoundingClientRect().top + window.scrollY)
  const before = await place()
  await page.getByRole('button', { name: /^Severe.*3 HP/ }).click()
  const ask = page.locator('.damage-ask')
  await expect(ask.getByRole('button', { name: /^Mark 3 Hit Points/ })).toBeFocused()
  // It moves no mark, and the thresholds stay in view, over the question.
  expect(await place()).toBe(before)
  const under = await ask.evaluate(
    el =>
      el.getBoundingClientRect().top -
      (document.querySelector('.thresholds')?.getBoundingClientRect().bottom ?? 0)
  )
  expect(under).toBeGreaterThan(0)

  await ask.getByRole('button', { name: /^Iron Will/ }).click()
  await ask.getByRole('button', { name: /^Get Back Up/ }).click()
  await ask
    .getByRole('button', { name: /^Use 2 Armor Slots, mark 1 Stress: no Hit Points/ })
    .click()
  await expect(ask).toHaveCount(0)
  await expect(marks(page, 'Armor Slots')).toHaveAccessibleName('Armor Slots: 2 of 4')
  await expect(marks(page, 'Stress')).toHaveAccessibleName(/^Stress: 1 of/)
  await expect(marks(page, 'Hit Points')).toHaveAccessibleName(/^Hit Points: 0 of/)
})

test('someone with nothing to use gets the two answers alone', async ({ page }) => {
  await openSheet(page, { class: 'rogue', traits, armor: 'gambeson-armor' })
  await page.getByRole('button', { name: /^Major.*2 HP/ }).click()
  const ask = page.locator('.damage-ask')
  await expect(ask.getByRole('button')).toHaveText([
    /^Mark 2 Hit Points\s*0 of \d+ marked$/,
    /^Use 1 Armor Slot, mark 1 Hit Point\s*0 of \d+ Armor Slots used$/,
    'Cancel'
  ])
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)

  // Escape closes it from the threshold too, where the focus is until the question takes it.
  const major = page.getByRole('button', { name: /^Major.*2 HP/ })
  await major.click()
  await expect(ask.getByRole('button', { name: /^Mark 2 Hit Points/ })).toBeFocused()
  await major.press('Escape')
  await expect(ask).toHaveCount(0)
})

test('the Unstoppable Die adds to damage, turns up with a hit, and bars two conditions', async ({
  page
}) => {
  await openSheet(page, guardian)
  await expect(page.getByRole('button', { name: 'Restrained' })).toBeDisabled()
  await page.getByRole('button', { name: 'Attack with Battleaxe' }).click()
  const tray = page.getByRole('region', { name: 'Dice' })
  await tray.getByRole('button', { name: 'Another modifier…' }).click()
  await expect(tray.getByText('Unstoppable Die, to damage')).toBeVisible()
  await tray.getByRole('button', { name: 'Roll only the damage' }).click()
  await tray.getByRole('button', { name: 'It marked HP: Unstoppable Die to 3' }).click()
  await expect(tray.getByRole('button', { name: /^It marked HP/ })).toHaveCount(0)
})

test('a Rogue adds Sneak Attack after the attack roll', async ({ page }) => {
  await openSheet(page, { class: 'rogue', traits, armor: 'gambeson-armor', primary: 'greatstaff' })
  await page.getByRole('button', { name: 'Attack with Greatstaff' }).click()
  const tray = page.getByRole('region', { name: 'Dice' })
  // Closed, "Another modifier" leaves nothing it held in the roll.
  const more = tray.getByRole('button', { name: 'Another modifier…' })
  await more.click()
  await tray.getByRole('button', { name: /^Sneak Attack/ }).click()
  await expect(tray.getByText(/magic \+ d6$/)).toBeVisible()
  await more.click()
  await expect(tray.getByText(/magic \+ d6$/)).toHaveCount(0)
  await tray.getByRole('button', { name: 'Roll', exact: true }).click()
  await tray.getByRole('button', { name: /^Sneak Attack/ }).click()
  await tray.getByRole('button', { name: 'It hits: roll damage + d6' }).click()
  // Powerful: one more die, the lowest discarded.
  await expect(tray.locator('.dice-damage')).toContainText('dropped')
})

test('Roll asks what to roll, a trait is one press, and Escape gives the focus back', async ({
  page
}) => {
  await openSheet(page, guardian)
  const roll = page.locator('.fabs').getByRole('button', { name: /^Roll/ })
  await roll.click()
  const tray = page.getByRole('region', { name: 'Dice' })
  await expect(tray).toBeFocused()
  await tray.getByRole('button', { name: '+2 Strength' }).click()
  await expect(tray.getByText('2d12 +2')).toBeVisible()
  await expect(tray.getByRole('button', { name: 'Roll', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(tray).toHaveCount(0)
  await expect(roll).toBeFocused()
})

test('opening the question makes nothing taller', async ({ page }) => {
  await openSheet(page, { class: 'guardian', subclass: 'stalwart', armor: 'chainmail-armor' })
  const tall = () => page.locator('.harm').evaluate(box => box.getBoundingClientRect().height)
  const before = await tall()
  await page.getByRole('button', { name: /^Major.*2 HP/ }).click()
  await expect(page.locator('.damage-ask')).toBeVisible()
  expect(await tall()).toBe(before)
})
