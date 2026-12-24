import { expect, test } from '@playwright/test'
import { marks, openSheet } from './_sheet'

const traits = { agility: 2, strength: 1, finesse: 1, instinct: 0, presence: 0, knowledge: -1 }

test('each roll asks for its paid choices again, and none can be taken without Hope', async ({
  page
}) => {
  await openSheet(page, {
    class: 'guardian',
    traits,
    experiences: ['Old Soldier', 'Night Watch'],
    play: { hope: 1 }
  })
  await page.locator('.dice-btn').click()
  const tray = page.getByRole('region', { name: 'Dice' })
  const agility = tray.getByRole('button', { name: '+2 Agility' })
  await agility.click()
  const exp = tray.getByRole('button', { name: /^Old Soldier/ })
  await exp.click()
  await expect(tray.getByText('2d12 +4')).toBeVisible()
  await expect(tray.getByText('Spends 1 Hope')).toBeVisible()
  await expect(tray.getByRole('button', { name: /^Night Watch/ })).toBeDisabled()
  await tray.getByRole('button', { name: 'Roll', exact: true }).click()
  await expect(tray.getByRole('button', { name: '‹ Back' })).toHaveCount(0)
  await tray.getByRole('button', { name: 'Done' }).click()
  await page.locator('.dice-btn').click()
  await agility.click()
  await expect(exp).toHaveAttribute('aria-pressed', 'false')
  await expect(tray.getByText('2d12 +2')).toBeVisible()
  await expect(tray.getByText(/^Spends/)).toHaveCount(0)
})

test("Brawler's Strike rolls with the trait picked, the best one first", async ({ page }) => {
  await openSheet(page, { class: 'brawler', traits, primary: 'unarmed', armor: 'unarmored' })
  await page.getByRole('button', { name: /Attack with Brawler.s Strike/ }).click()
  const tray = page.getByRole('region', { name: 'Dice' })
  await expect(tray.getByText('2d12 +2')).toBeVisible()
  await tray.getByRole('button', { name: /^Strength/ }).click()
  await expect(tray.getByText('2d12 +1')).toBeVisible()
  await tray.getByRole('button', { name: 'Another modifier…' }).click()
  await tray.getByLabel('Damage modifier').fill('2')
  await expect(tray.getByText('1d8+1d6+2 physical')).toBeVisible()
  await tray.getByRole('button', { name: 'Roll', exact: true }).click()
  // The hit itself can add to it.
  await tray.getByLabel('Damage modifier').fill('3')
  await tray.getByRole('button', { name: 'It hits: roll damage' }).click()
  await expect(tray.locator('.dice-damage')).toContainText('+3')
})

test('a Warrior holds a secondary beside a two-handed weapon and adds the level to damage', async ({
  page
}) => {
  await openSheet(page, {
    class: 'warrior',
    traits,
    primary: 'longsword',
    secondary: 'shortsword',
    armor: 'unarmored'
  })
  const gear = page.getByRole('region', { name: 'Weapons' })
  await expect(gear.getByRole('button', { name: 'Attack with Shortsword' })).toBeVisible()
  await expect(gear.getByRole('button', { name: 'Attack with Longsword' })).toHaveAttribute(
    'title',
    /damage 1d10\+4$/
  )
})

test('Roll walks through three steps: what, the choices, the result with its Undo', async ({
  page
}) => {
  await page.addInitScript(() => {
    // Every die lands on 1: a critical, which gives a Hope.
    crypto.getRandomValues = <T>(a: T) => a
    Math.random = () => 0
  })
  await openSheet(page, {
    class: 'wizard',
    subclass: 'school-of-war',
    traits: { ...traits, knowledge: 2 },
    primary: 'greatstaff',
    cards: ['book-of-ava', 'book-of-illiat'],
    play: { hope: 2 }
  })
  const tray = page.getByRole('region', { name: 'Dice' })
  await page.locator('.dice-btn').click()
  await expect(tray.getByRole('heading', { name: 'What are you rolling?' })).toBeVisible()
  await expect(
    tray.getByRole('region', { name: 'Cast' }).getByRole('button', { name: /^Book of/ })
  ).toHaveCount(2)
  await tray.getByRole('button', { name: /^Greatstaff/ }).click()
  await tray.getByRole('button', { name: '‹ Back' }).click()
  await tray.getByRole('button', { name: /^Greatstaff/ }).click()
  await tray.getByRole('button', { name: 'Roll', exact: true }).click()
  const hope = marks(page, 'Hope')
  await expect(hope).toHaveAccessibleName('Hope: 3 of 6')
  // The tray's own Undo is the only one: no message repeats it.
  await expect(page.locator('.undo-toast')).toBeHidden()
  await tray.getByRole('button', { name: 'Undo' }).click()
  await expect(hope).toHaveAccessibleName('Hope: 2 of 6')
  await expect(tray.getByText(/^Undone/)).toBeVisible()
  await expect(tray).toBeFocused()
  await tray.getByRole('button', { name: 'Done' }).click()
  await expect(tray).toHaveCount(0)
})

test('weapons and cards are rolled by a button of their own, traits and Experiences by a press', async ({
  page
}) => {
  await openSheet(page, {
    class: 'wizard',
    subclass: 'school-of-war',
    traits,
    primary: 'greatstaff',
    cards: ['book-of-ava', 'book-of-illiat'],
    experiences: ['Old Soldier', 'Night Watch']
  })
  await expect(page.getByRole('button', { name: 'Attack with Greatstaff' })).toHaveText('Attack')
  await expect(page.getByRole('button', { name: 'Cast Book of Ava' })).toHaveText('Cast')
  // Six traits and two Experiences.
  const press = page.locator('.halves').getByRole('button', { name: /^Roll/ })
  await expect(press).toHaveCount(8)
  const tray = page.getByRole('region', { name: 'Dice' })
  await page.getByRole('button', { name: 'Roll Agility +2' }).click()
  await expect(tray.getByText('2d12 +2')).toBeVisible()
  await tray.getByRole('button', { name: 'Close the dice' }).click()
  // An Experience is in the roll already, for its Hope; the trait is still to choose.
  await page.getByRole('button', { name: 'Roll with Old Soldier +2' }).click()
  await expect(tray.getByRole('button', { name: /^Old Soldier/ })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(tray.getByText('2d12 +4')).toBeVisible()
})

test('the tray keeps the focus through Other dice and Help an Ally, so Escape closes it', async ({
  page
}) => {
  await openSheet(page, { class: 'guardian', traits, play: { hope: 1 } })
  const tray = page.getByRole('region', { name: 'Dice' })
  await page.locator('.dice-btn').click()
  await tray.getByRole('button', { name: /^Other dice/ }).click()
  await expect(tray).toBeFocused()
  await tray.getByRole('button', { name: '‹ Back' }).click()
  await tray.getByRole('button', { name: /^Help an Ally/ }).click()
  await tray.getByRole('button', { name: 'Roll', exact: true }).click()
  await expect(tray).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(tray).toHaveCount(0)
})

test('a roll is in the air for a moment, and closing the tray before it lands rolls nothing', async ({
  page
}) => {
  await openSheet(page, {
    class: 'guardian',
    traits,
    experiences: ['Old Soldier'],
    play: { hope: 1 }
  })
  const tray = page.getByRole('region', { name: 'Dice' })
  const plate = page.getByRole('status').filter({ hasText: 'Rolling…' })
  const ready = async () => {
    await page.locator('.dice-btn').click()
    await tray.getByRole('button', { name: '+2 Agility' }).click()
    await tray.getByRole('button', { name: /^Old Soldier/ }).click()
    await tray.getByRole('button', { name: 'Roll', exact: true }).click()
    await expect(plate).toBeVisible()
    // Nothing is spent until it lands.
    await expect(marks(page, 'Hope')).toHaveAccessibleName('Hope: 1 of 6')
  }
  await ready()
  await page.keyboard.press('Escape')
  await expect(tray).toHaveCount(0)
  await expect(plate).toHaveCount(0)
  await page.waitForTimeout(1000)
  await expect(marks(page, 'Hope')).toHaveAccessibleName('Hope: 1 of 6')
  // By its button too, though the page takes no other press meanwhile.
  await ready()
  await tray.getByRole('button', { name: 'Close the dice' }).click()
  await expect(tray).toHaveCount(0)
  await page.waitForTimeout(1000)
  await expect(marks(page, 'Hope')).toHaveAccessibleName('Hope: 1 of 6')
  await ready()
  await expect(tray.getByRole('button', { name: 'Done' })).toBeVisible()
  await expect(plate).toHaveCount(0)
})
