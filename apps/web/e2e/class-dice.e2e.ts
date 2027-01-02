import { expect, type Page, test } from '@playwright/test'
import { marks, openSheet, toTab } from './_sheet'

/** Each class's own dice and tokens, from the card that carries them to the roll that spends them. */

const base = {
  ancestry: 'human',
  community: 'loreborne',
  armor: 'gambeson-armor',
  traits: { agility: 1, strength: 2, finesse: 0, instinct: 1, presence: 1, knowledge: -1 },
  experiences: ['Sailor', 'Star reader'],
  levels: [],
  cards: []
}
const warlock = { ...base, class: 'warlock', subclass: 'pact-of-the-endless', primary: 'wand' }
const slayer = {
  ...base,
  class: 'warrior',
  subclass: 'call-of-the-slayer',
  primary: 'longsword',
  play: { hope: 2, counters: { 'subclass:Foundation:Slayer': 1 } }
}
const tray = (page: Page) => page.getByRole('region', { name: 'Dice' })
const card = (page: Page, name: string) => page.locator('.blk', { hasText: name })

/** Every die lands on 1: a Duality roll is a critical, which gives a Hope. */
const allOnes = (page: Page) =>
  page.addInitScript(() => {
    crypto.getRandomValues = <T>(a: T) => a
    Math.random = () => 0
  })

test('a Warlock names a patron, and spends a Favor on a Patron Die', async ({ page }) => {
  await openSheet(page, warlock)
  await toTab(page, 'Features')
  await page.getByLabel('Patron', { exact: true }).fill('The Tide')
  await page.reload()
  await expect(page.getByLabel('Patron', { exact: true })).toHaveValue('The Tide')
  await toTab(page, 'Play')
  await expect(page.getByRole('toolbar', { name: 'Favor: 3 of 6' })).toBeVisible()
  await page.locator('.dice-btn').click()
  await tray(page).getByRole('button', { name: '+1 Agility' }).click()
  await tray(page).getByRole('button', { name: 'Patron Die d6' }).click()
  await expect(tray(page).getByText('2d12 +1 + d6')).toBeVisible()
  await expect(tray(page).getByText('Spends a Patron Die')).toBeVisible()
  await tray(page).getByRole('button', { name: 'Roll', exact: true }).click()
  await expect(tray(page).getByText(/Patron Die d6: \+/)).toBeVisible()
  await expect(page.getByRole('toolbar', { name: 'Favor: 2 of 6' })).toBeVisible()
})

test('a Warlock takes a Favor instead of the Hope', async ({ page }) => {
  await allOnes(page)
  await openSheet(page, { ...warlock, play: { hope: 2 } })
  await page.locator('.dice-btn').click()
  await tray(page).getByRole('button', { name: '+1 Agility' }).click()
  await tray(page).getByRole('button', { name: 'Roll', exact: true }).click()
  const take = tray(page).getByRole('button', { name: 'Take a Favor instead of the Hope' })
  await take.click()
  await expect(take).toHaveCount(0)
  await expect(marks(page, 'Hope')).toHaveAccessibleName('Hope: 2 of 6')
  await expect(page.getByRole('toolbar', { name: 'Favor: 4 of 6' })).toBeVisible()
  // The swap undone, the choice is there again; the roll undone, it is not.
  await page.locator('.undo-toast').getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(take).toBeVisible()
  await tray(page).getByRole('button', { name: 'Undo' }).click()
  await expect(take).toHaveCount(0)
})

test('Deathless Embrace spends a Favor for each die', async ({ page }) => {
  await openSheet(page, warlock)
  await page.locator('.dice-btn').click()
  const embrace = tray(page).getByRole('button', { name: /^Deathless Embrace/ })
  await embrace.click()
  await tray(page).getByLabel('Favor spent').fill('2')
  await tray(page).getByRole('button', { name: 'Roll 2d6' }).click()
  await expect(tray(page).locator('.dice-damage')).toContainText('at 4 or higher')
  await expect(page.getByRole('toolbar', { name: 'Favor: 1 of 6' })).toBeVisible()
  // Once per rest.
  await expect(tray(page).getByRole('button', { name: 'Roll 2d6' })).toBeDisabled()
  await tray(page).getByRole('button', { name: 'Back' }).click()
  await expect(embrace).toBeDisabled()
  await expect(embrace).toContainText('Used until you rest')
})

test('a Slayer spends a die on damage', async ({ page }) => {
  await openSheet(page, slayer)
  await page.getByRole('button', { name: 'Attack with Longsword' }).click()
  // Picked before the attack, the die goes on the attack alone.
  const die = tray(page).getByRole('button', { name: 'Slayer Die d6' })
  await die.click()
  await expect(tray(page).locator('dd', { hasText: 'd6' })).toHaveCount(1)
  await die.click()
  await tray(page).getByRole('button', { name: 'Roll', exact: true }).click()
  await expect(tray(page).getByRole('button', { name: /^It hits/ })).toBeVisible()
  await tray(page).getByRole('button', { name: 'Slayer Die d6' }).click()
  await tray(page).getByRole('button', { name: 'It hits: roll damage + d6' }).click()
  await expect(page.getByRole('toolbar', { name: 'Slayer Dice: 0 of 1' })).toBeVisible()
})

test('a Seraph rolls Prayer Dice with the session and turns one into Hope', async ({ page }) => {
  await openSheet(page, {
    ...base,
    class: 'seraph',
    subclass: 'winged-sentinel',
    primary: 'longsword',
    play: { hope: 0 }
  })
  await page.locator('.dice-btn').click()
  await tray(page)
    .getByRole('region', { name: 'Called for now' })
    .getByRole('button', { name: /^Prayer Dice/ })
    .click()
  await tray(page).getByRole('button', { name: 'Done' }).click()
  await expect(page.locator('.prayer-die')).toHaveCount(2)
  await page
    .getByRole('button', { name: /^Spend the \d for Hope/ })
    .first()
    .click()
  await expect(page.locator('.prayer-die')).toHaveCount(1)
  await expect(marks(page, 'Hope')).not.toHaveAccessibleName('Hope: 0 of 6')
})

test('a Brawler starts a combo strike for a Stress', async ({ page }) => {
  await openSheet(page, { ...base, class: 'brawler', subclass: 'juggernaut' })
  await page.locator('.dice-btn').click()
  await tray(page)
    .getByRole('button', { name: /^Combo Strike/ })
    .click()
  await tray(page).getByRole('button', { name: 'Combo strike: mark a Stress, d4' }).click()
  await expect(tray(page).locator('.dice-damage')).toContainText('combo strike')
  await expect(page.getByRole('toolbar', { name: /^Stress: 1 of/ })).toBeVisible()
})

test('a Vampire with no tokens rolls with disadvantage; one with a token rolls a d20 Fear Die', async ({
  page
}) => {
  const vampire = {
    ...base,
    class: 'guardian',
    subclass: 'stalwart',
    primary: 'longsword',
    transformation: 'vampire'
  }
  await openSheet(page, { ...vampire, play: { feed: 1 } })
  await page.locator('.dice-btn').click()
  await tray(page).getByRole('button', { name: '+1 Agility' }).click()
  await tray(page).getByRole('button', { name: 'Feed token: d20 Fear Die' }).click()
  await expect(tray(page).getByText('d12 + d20 +1')).toBeVisible()
  await tray(page).getByRole('button', { name: 'Roll', exact: true }).click()
  await expect(tray(page).getByText('A Feed token spent: the Fear Die was a d20')).toBeVisible()
  await tray(page).getByRole('button', { name: 'Done' }).click()
  await toTab(page, 'Features')
  await page.getByRole('button', { name: 'Attack with Fangs' }).click()
  await expect(
    tray(page).getByRole('button', { name: 'Disadvantage', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
})

test('a Werewolf’s Wolf Form adds a d10 to attacks until it ends', async ({ page }) => {
  await openSheet(page, {
    ...base,
    class: 'guardian',
    subclass: 'stalwart',
    primary: 'longsword',
    transformation: 'werewolf'
  })
  await toTab(page, 'Features')
  await card(page, 'Wolf Form').getByRole('button', { name: 'Enter: a Stress' }).click()
  await toTab(page, 'Play')
  await page.getByRole('button', { name: 'Attack with Longsword' }).click()
  await expect(tray(page).getByText(/^2d12 \S+ \+ d10$/)).toBeVisible()
  await tray(page).getByRole('button', { name: 'Back' }).click()
  await tray(page)
    .getByRole('button', { name: /^Howling Rampage/ })
    .click()
  await tray(page).getByRole('button', { name: 'Roll damage 1d20 physical' }).click()
  await expect(tray(page).getByRole('button', { name: 'Roll damage 1d20 physical' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await toTab(page, 'Features')
  await expect(
    card(page, 'Wolf Form').getByRole('button', { name: 'Enter: a Stress' })
  ).toBeVisible()
})
