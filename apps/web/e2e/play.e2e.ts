import { expect, type Locator, type Page, test } from '@playwright/test'
import { marks, openSheet, sheetWindow, toTab } from './_sheet'

/** What a player does mid-scene: death moves, Experiences, potions, a card's dice, vault swaps. */

const wizard = {
  class: 'wizard',
  subclass: 'school-of-knowledge',
  ancestry: 'gnome',
  community: 'loreborne',
  primary: 'wand',
  armor: 'gambeson-armor',
  potion: 'health',
  experiences: ['Archivist', 'Star reader'],
  levels: [],
  cards: ['book-of-illiat', 'book-of-tyfar', 'book-of-ava'],
  play: { hp: 2, hope: 3, stress: 0, vault: ['book-of-ava'] }
}

test('an Experience’s Hope is spent once, by the roll', async ({ page }) => {
  await openSheet(page, wizard)
  await page.locator('.dice-btn').click()
  const tray = page.getByRole('region', { name: 'Dice' })
  await tray.getByRole('button', { name: /Knowledge$/ }).click()
  await tray.getByRole('button', { name: /^Archivist/ }).click()
  await expect(marks(page, 'Hope')).toHaveAccessibleName('Hope: 3 of 6')
  await tray.getByRole('button', { name: 'Roll', exact: true }).click()
  await expect(tray.getByText('1 Hope spent on Archivist')).toBeVisible()
})

test('a potion clears Hit Points and leaves the bag', async ({ page }) => {
  await openSheet(page, { ...wizard, play: { ...wizard.play, hp: 4 } })
  await toTab(page, 'Gear')
  await page.getByRole('button', { name: 'Use Minor Health Potion' }).click()
  await expect(page.getByRole('button', { name: 'Use Minor Health Potion' })).toHaveCount(0)
  await toTab(page, 'Play')
  await expect(marks(page, 'Hit Points')).not.toHaveAccessibleName(/^Hit Points: 4 of/)
})

test('a card rolls the dice its text asks for', async ({ page }) => {
  await openSheet(page, wizard)
  await page.getByRole('button', { name: 'Cast Book of Tyfar' }).click()
  const tray = page.getByRole('region', { name: 'Dice' })
  await tray.getByRole('button', { name: 'Roll damage 2d6 magic' }).click()
  await expect(tray.locator('.dice-damage')).toContainText('magic')
})

test('helping an ally spends a Hope and rolls a d6', async ({ page }) => {
  await openSheet(page, wizard)
  await page.locator('.dice-btn').click()
  const tray = page.getByRole('region', { name: 'Dice' })
  await tray.getByRole('button', { name: /^Help an Ally/ }).click()
  await expect(tray.getByText('Spends 1 Hope')).toBeVisible()
  await tray.getByRole('button', { name: 'Roll', exact: true }).click()
  await expect(tray.getByText(/^Tell your ally to add/)).toBeVisible()
  await expect(marks(page, 'Hope')).toHaveAccessibleName('Hope: 2 of 6')
})

/** Avoid Death, taken. */
const avoid = (moves: Locator) =>
  moves.getByRole('listitem').filter({ hasText: 'Avoid Death' }).getByRole('button').click()

/** Opens the death moves from the sheet, in their window. */
async function dying(page: Page) {
  await page
    .locator('.last-hp')
    .getByRole('button', { name: /death move$/ })
    .click()
  return sheetWindow(page, 'Death move')
}

test('the last mark of a line says what happens next, and not before', async ({ page }) => {
  await openSheet(page, wizard)
  const side = page.locator('.half-dark')
  const says = [
    /Every Armor Slot is marked\. Armor can’t lower damage/,
    /Every Stress is marked, so you are Vulnerable until you clear one\. If you must mark another/,
    /Last Hit Point marked\. Your death move decides/
  ]
  for (const line of says) await expect(side).not.toContainText(line)
  for (const [i, name] of ['Armor Slots', 'Stress', 'Hit Points'].entries()) {
    await marks(page, name).getByRole('button').last().click()
    await expect(side).toContainText(says[i] as RegExp)
  }
})

test('the last Hit Point offers the death moves in a window, and Hope a scar', async ({ page }) => {
  await openSheet(page, { ...wizard, play: { ...wizard.play, hp: 99 } })
  const moves = await dying(page)
  await expect(moves.getByRole('listitem')).toHaveText([
    /^Blaze of Glory/,
    /^Avoid Death/,
    /^Risk It All/
  ])
  await moves.getByRole('button', { name: 'Not yet' }).click()
  await expect(moves).toHaveCount(0)
  // Roll leads there too.
  await page.locator('.dice-btn').click()
  await page.getByRole('button', { name: /^A death move/ }).click()
  await expect(page.getByRole('region', { name: 'Dice' })).toHaveCount(0)
  await expect(moves).toBeVisible()
  await page.keyboard.press('Escape')
  // A scar is Hope's.
  await page.locator('.vital-hope .vital-name .tell').click()
  await page.getByRole('button', { name: 'Gain a scar' }).click()
  await expect(page.locator('.hope-box')).toContainText('1 slot scarred')
})

test('a death move taken stays taken through a reload', async ({ page }) => {
  await openSheet(page, { ...wizard, play: { ...wizard.play, hp: 99 } })
  await avoid(await dying(page))
  await expect(page.locator('.death-came')).toContainText('Avoid Death: Hope Die')
  await page.reload()
  await expect(page.locator('.death-came')).toContainText('Avoid Death: Hope Die')
  await expect(page.getByRole('button', { name: 'Make a death move' })).toHaveCount(0)
})

test('Undo after a scar from Avoid Death offers the moves again', async ({ page }) => {
  await page.addInitScript(() => {
    // Every die lands on 1.
    crypto.getRandomValues = <T>(a: T) => a
    Math.random = () => 0
  })
  await openSheet(page, { ...wizard, play: { ...wizard.play, hp: 99, hope: 6 } })
  await avoid(await dying(page))
  await expect(page.locator('.death-came')).toContainText('a scar')
  await expect(page.getByRole('button', { name: 'Choose again' })).toHaveCount(0)
  await sheetWindow(page, 'Death move').getByRole('button', { name: 'Done' }).click()
  await expect(marks(page, 'Hope')).toHaveAccessibleName('Hope: 5 of 5')
  await page
    .locator('.fabs, .undo-toast')
    .getByRole('button', { name: 'Undo', exact: true })
    .filter({ visible: true })
    .first()
    .click()
  await expect(page.locator('.death-came')).toHaveCount(0)
  await expect(marks(page, 'Hope')).toHaveAccessibleName('Hope: 6 of 6')
  await expect(page.locator('.last-hp').getByRole('button')).toHaveText('Make a death move')
})

test('Undo after Risk It All brings back the dice to divide again', async ({ page }) => {
  await openSheet(page, {
    ...wizard,
    play: { ...wizard.play, hp: 99, stress: 3, death: { hope: 8, fear: 3 } }
  })
  const moves = await dying(page)
  const came = page.locator('.death-came')
  await came.getByLabel('Hit Points').fill('0')
  await came.getByRole('button', { name: 'Clear them' }).click()
  await expect(came).toContainText('you stay on your feet')
  await moves.getByRole('button', { name: 'Done' }).click()
  await page
    .locator('.fabs, .undo-toast')
    .getByRole('button', { name: 'Undo', exact: true })
    .filter({ visible: true })
    .first()
    .click()
  await dying(page)
  await expect(came).toContainText('Hope 8, Fear 3')
  await came.getByRole('button', { name: 'Clear them' }).click()
  await expect(page.locator('.last-hp')).toHaveCount(0)
})

test('a full Stress track offers a Hit Point instead', async ({ page }) => {
  await openSheet(page, { ...wizard, play: { ...wizard.play, stress: 99 } })
  await page.getByRole('button', { name: 'Mark a Hit Point' }).click()
  await expect(marks(page, 'Hit Points')).toHaveAccessibleName(/^Hit Points: 3 of/)
})

test('a full loadout swaps a card out for one from the vault', async ({ page }) => {
  const cards = ['book-of-illiat', 'book-of-tyfar', 'book-of-ava', 'bolt-beacon', 'mending-touch']
  await openSheet(page, {
    ...wizard,
    cards: [...cards, 'reassurance'],
    play: { ...wizard.play, vault: ['reassurance'] }
  })
  await page.getByLabel('Set aside for Reassurance').selectOption({ label: 'Bolt Beacon' })
  await page
    .locator('[data-deck="vault"]')
    .getByRole('button', { name: /Move to loadout|Swap in at a rest/ })
    .click()
  await expect(page.locator('[data-deck="vault"] .blk', { hasText: 'Bolt Beacon' })).toBeVisible()
  await expect(page.locator('[data-deck="loadout"] .blk', { hasText: 'Reassurance' })).toBeVisible()
})

test('levelling up with a full loadout says where the new card goes', async ({ page }) => {
  const picks = [
    { kind: 'stress', tier: 2 },
    { kind: 'evasion', tier: 2 }
  ]
  await page.addInitScript(
    draft => {
      const key = 'duality.levelup.e2e-sheet.2'
      if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, draft)
      sessionStorage.setItem(`${key}.step`, 'review')
    },
    JSON.stringify({
      advancements: ['hp', 'hp'].map(kind => ({ kind, tier: 2 })),
      card: 'reassurance'
    })
  )
  await openSheet(page, {
    ...wizard,
    traits: { agility: 1, strength: -1, finesse: 1, instinct: 0, presence: 0, knowledge: 2 },
    classItem: 0,
    cards: ['book-of-illiat', 'book-of-tyfar', 'book-of-ava'],
    levels: [
      { experience: 'Tide watcher', advancements: picks, card: 'bolt-beacon' },
      { advancements: picks, card: 'mending-touch' }
    ],
    play: { ...wizard.play, vault: [] }
  })
  await page.getByRole('link', { name: 'Level up' }).click()
  const aside = page.getByRole('group', { name: 'Your loadout is full' })
  await expect(aside).toContainText('Reassurance goes to your vault')
  await aside.getByRole('button', { name: 'Bolt Beacon' }).click()
  await expect(aside).toContainText('Reassurance joins your loadout')
  await page.getByRole('button', { name: 'Confirm level 4' }).click()
  await expect(page.locator('[data-deck="vault"] .blk', { hasText: 'Bolt Beacon' })).toBeVisible()
  await expect(page.locator('[data-deck="loadout"] .blk', { hasText: 'Reassurance' })).toBeVisible()
})

test('Rest keeps what was picked through a press beside it, and fits a short screen', async ({
  page
}) => {
  await openSheet(page, wizard)
  await page.getByRole('button', { name: 'Rest', exact: true }).click()
  const rest = sheetWindow(page, 'Rest')
  await rest.getByRole('button', { name: /^Add/ }).first().click()
  await expect(rest).toContainText('1 of 2 chosen')
  await page.mouse.click(4, 4)
  await expect(rest).toContainText('1 of 2 chosen')
  await page.setViewportSize({ width: 700, height: 320 })
  const take = rest.getByRole('button', { name: 'Take the short rest' })
  await take.scrollIntoViewIfNeeded()
  await expect(take).toBeInViewport({ ratio: 1 })
  // The × calls the window off.
  await rest.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(rest).toHaveCount(0)
})

test('the × of a window calls off a roll in the air', async ({ page }) => {
  await openSheet(page, { ...wizard, play: { ...wizard.play, hp: 99 } })
  const moves = await dying(page)
  await avoid(moves)
  await moves.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(moves).toHaveCount(0)
  await expect(page.locator('.death-came')).toHaveCount(0)
  await expect(page.locator('.last-hp').getByRole('button', { name: /death move$/ })).toBeVisible()
})
