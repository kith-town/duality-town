import { expect, type Page, test } from '@playwright/test'
import { openSheet } from './_sheet'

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
const card = (page: Page, name: string) => page.locator('.pcard.ability', { hasText: name })

/** Every die lands on 1: a Duality roll is a critical, which gives a Hope. */
const allOnes = (page: Page) =>
  page.addInitScript(() => {
    crypto.getRandomValues = <T>(a: T) => a
    Math.random = () => 0
  })

test('a Warlock names a patron, and spends a Favor on a Patron Die', async ({ page }) => {
  await openSheet(page, warlock)
  await page.getByLabel('Patron', { exact: true }).fill('The Tide')
  await page.reload()
  await expect(page.getByLabel('Patron', { exact: true })).toHaveValue('The Tide')
  await expect(page.getByRole('group', { name: 'Favor: 3 of 6' })).toBeVisible()
  await page.locator('.dice-btn').click()
  await tray(page).getByRole('button', { name: 'Patron Die d6' }).click()
  await tray(page)
    .getByRole('button', { name: /^Roll 2d12 \+ d6/ })
    .click()
  await expect(tray(page).getByText(/^Patron Die d6: \+/)).toBeVisible()
  await expect(page.getByRole('group', { name: 'Favor: 2 of 6' })).toBeVisible()
})

test('a Warlock takes a Favor instead of the Hope', async ({ page }) => {
  await allOnes(page)
  await openSheet(page, { ...warlock, play: { hope: 2 } })
  await page.locator('.dice-btn').click()
  await tray(page)
    .getByRole('button', { name: /^Roll 2d12/ })
    .click()
  const take = tray(page).getByRole('button', { name: 'Take a Favor instead of the Hope' })
  await take.click()
  await expect(take).toHaveCount(0)
  await expect(page.locator('.hope-sec .box-label')).toContainText('2/6')
  await expect(page.getByRole('group', { name: 'Favor: 4 of 6' })).toBeVisible()
  // The swap undone, the choice is there again; the roll undone, it is not.
  const undo = page
    .locator('.fabs, .undo-toast')
    .getByRole('button', { name: 'Undo', exact: true })
    .filter({ visible: true })
    .first()
  await undo.click()
  await expect(take).toBeVisible()
  await tray(page).getByRole('button', { name: 'Roll again' }).click()
  await tray(page)
    .getByRole('button', { name: /^Roll 2d12/ })
    .click()
  await expect(take).toBeVisible()
  await undo.click()
  await expect(take).toHaveCount(0)
})

test('Deathless Embrace spends a Favor for each die', async ({ page }) => {
  await openSheet(page, warlock)
  await page.getByRole('button', { name: 'Roll Deathless Embrace' }).click()
  await tray(page).getByLabel('Favor spent').fill('2')
  await tray(page).getByRole('button', { name: 'Roll 2d6' }).click()
  await expect(tray(page).locator('.dice-damage')).toContainText('at 4 or higher')
  await expect(page.getByRole('group', { name: 'Favor: 1 of 6' })).toBeVisible()
  // Once per rest.
  await expect(page.getByRole('button', { name: 'Roll Deathless Embrace' })).toBeDisabled()
  await expect(tray(page).getByRole('button', { name: 'Roll 2d6' })).toBeDisabled()
})

test('a Slayer spends a die on damage', async ({ page }) => {
  await openSheet(page, slayer)
  await page.getByRole('button', { name: 'Roll Longsword attack' }).click()
  await tray(page)
    .getByRole('button', { name: /^Roll 2d12/ })
    .click()
  await tray(page).getByRole('button', { name: 'Slayer Die d6' }).click()
  await tray(page)
    .getByRole('button', { name: /^Roll damage .* \+ d6/ })
    .click()
  await expect(page.getByRole('group', { name: 'Slayer Dice: 0 of 1' })).toBeVisible()
})

test('a Seraph rolls Prayer Dice with the session and turns one into Hope', async ({ page }) => {
  await openSheet(page, {
    ...base,
    class: 'seraph',
    subclass: 'winged-sentinel',
    primary: 'longsword',
    play: { hope: 0 }
  })
  await page.getByRole('button', { name: 'Roll 2d4 Prayer Dice' }).click()
  await expect(page.locator('.prayer-die')).toHaveCount(2)
  await page
    .getByRole('button', { name: /^Spend the \d for Hope/ })
    .first()
    .click()
  await expect(page.locator('.prayer-die')).toHaveCount(1)
  await expect(page.locator('.hope-sec .box-label')).not.toContainText('0/6')
})

test('a Brawler starts a combo strike for a Stress', async ({ page }) => {
  await openSheet(page, { ...base, class: 'brawler', subclass: 'juggernaut' })
  await page.getByRole('button', { name: 'Roll a combo strike' }).click()
  await tray(page).getByRole('button', { name: 'Combo strike: a Stress, d4' }).click()
  await expect(tray(page).locator('.dice-damage')).toContainText('combo strike')
  await expect(page.getByRole('group', { name: /^Stress: 1 of/ })).toBeVisible()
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
  await page.getByRole('button', { name: 'Roll with a d20 Fear Die: a Feed token' }).click()
  await tray(page)
    .getByRole('button', { name: /^Roll d12 \+ d20/ })
    .click()
  await expect(tray(page).getByText('A Feed token spent: the Fear Die was a d20')).toBeVisible()
  await page.getByRole('button', { name: 'Roll Fangs attack' }).click()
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
  await card(page, 'Wolf Form').getByRole('button', { name: 'Enter: a Stress' }).click()
  await page.getByRole('button', { name: 'Roll Longsword attack' }).click()
  await expect(tray(page).getByRole('button', { name: /^Roll 2d12\S* \+ d10/ })).toBeVisible()
  await page.getByRole('button', { name: 'Roll Howling Rampage' }).click()
  await tray(page).getByRole('button', { name: 'Roll damage 1d20 phy' }).click()
  await expect(tray(page).getByRole('button', { name: 'Roll damage 1d20 phy' })).toBeDisabled()
  await expect(
    card(page, 'Wolf Form').getByRole('button', { name: 'Enter: a Stress' })
  ).toBeVisible()
})
