import { expect, type Page, test } from '@playwright/test'
import { openSheet, toTab } from './_sheet'

/** The Martial Artist's Focus and stances, on the sheet and at level up; and a companion's training. */

const FOCUS = 'subclass:Foundation:Stance Fighter'
const base = {
  ancestry: 'human',
  community: 'loreborne',
  armor: 'gambeson-armor',
  traits: { agility: 1, strength: 2, finesse: 0, instinct: 1, presence: 0, knowledge: -1 },
  experiences: ['Sailor', 'Star reader'],
  potion: 'health',
  classItem: 0,
  levels: [],
  cards: ['deft-maneuvers', 'untouchable']
}
const martial = { ...base, class: 'brawler', subclass: 'martial-artist', primary: 'unarmed' }
const tray = (page: Page) => page.getByRole('region', { name: 'Dice' })

test('a Martial Artist learns two stances, shifts into one and drops out of it', async ({
  page
}) => {
  await openSheet(page, { ...martial, play: { counters: { [FOCUS]: 1 } } })
  await toTab(page, 'Features')
  await expect(page.getByText('2 to choose')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Learn Anchored' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Learn Reliable' }).click()
  await page.getByRole('button', { name: 'Learn Quick' }).click()
  await expect(page.getByText('Learn a stance')).toHaveCount(0)

  await page.getByRole('button', { name: 'Shift into Reliable for a Focus' }).click()
  await expect(page.getByRole('button', { name: 'Shift into Quick for a Focus' })).toBeDisabled()
  await toTab(page, 'Play')
  await expect(page.getByRole('toolbar', { name: 'Focus: 0 of 6' })).toBeVisible()
  await page.getByRole('button', { name: 'Attack with Brawler’s Strike' }).click()
  await expect(tray(page).getByText('Reliable stance')).toBeVisible()
  await expect(tray(page).getByText('2d12 +3')).toBeVisible()
  await tray(page).getByRole('button', { name: 'Close the dice' }).click()

  await page.locator('.dice-btn').click()
  const refocus = tray(page).getByRole('button', { name: /^Refocus/ })
  await refocus.click()
  await expect(tray(page).getByText(/^Rolled \d/)).toBeVisible()
  // An Attack on the sheet takes the place of what was thrown.
  await page
    .getByRole('button', { name: 'Attack with Brawler’s Strike' })
    .evaluate(b => (b as HTMLElement).click())
  await expect(tray(page).getByText('2d12 +3')).toBeVisible()
  await tray(page).getByRole('button', { name: '‹ Back' }).click()
  await expect(refocus).toBeDisabled()
  await tray(page).getByRole('button', { name: 'Close the dice' }).click()
  await toTab(page, 'Features')
  await page.getByRole('button', { name: 'Drop out of Reliable' }).click()
  await expect(page.getByRole('button', { name: 'Shift into Reliable for a Focus' })).toBeEnabled()
})

test('a level up offers a stance', async ({ page }) => {
  await openSheet(page, { ...martial, stances: ['quick', 'reliable'] })
  await page.goto(`${page.url()}level/`)
  const steps = page.getByRole('navigation', { name: 'Level up steps' })
  await steps.getByRole('button', { name: /Advancements/ }).click()
  await page.getByRole('button', { name: 'Learn Anchored' }).click()
  await expect(page.getByRole('button', { name: 'Remove Anchored' })).toBeVisible()
  await steps.getByRole('button', { name: /Review/ }).click()
  await expect(page.getByRole('row', { name: /Anchored stance/ })).toBeVisible()
  await expect(page.getByText('Still to choose')).toHaveCount(0)
})

const wolf = {
  name: 'Ash',
  animal: 'Wolf',
  attack: 'Bite',
  damageType: 'physical',
  experiences: ['Scout', 'Fetch'],
  stressSlots: 3,
  training: [] as { option: string }[]
}
const ranger = {
  ...base,
  class: 'ranger',
  subclass: 'beastbound',
  primary: 'shortbow',
  cards: ['gifted-tracker', 'untouchable']
}

test('a companion’s training past its levels says it does not count', async ({ page }) => {
  await openSheet(page, { ...ranger, companion: { ...wolf, training: [{ option: 'aware' }] } })
  await expect(page.locator('.wp', { hasText: 'Aware' })).toContainText('it does not count')
})

test('a level up offers a companion its training', async ({ page }) => {
  await openSheet(page, {
    ...ranger,
    companion: wolf
  })
  await page.goto(`${page.url()}level/`)
  const steps = page.getByRole('navigation', { name: 'Level up steps' })
  await steps.getByRole('button', { name: /Review/ }).click()
  await expect(page.getByText(/Still to choose.*1 companion training/)).toBeVisible()
  await steps.getByRole('button', { name: /Advancements/ }).click()
  await page.getByRole('button', { name: 'Train Aware' }).click()
  await expect(page.getByText('1 to choose')).toHaveCount(0)
  await steps.getByRole('button', { name: /Review/ }).click()
  await expect(page.getByRole('row', { name: /Companion: Aware/ })).toBeVisible()
})

test('Focus Cannon and Honed each cost a Focus', async ({ page }) => {
  const level = { advancements: [], card: null }
  const third = { ...level, advancements: [{ kind: 'subclass', tier: 3 }] }
  await openSheet(page, {
    ...martial,
    levels: [level, level, level, level, level, third],
    stances: ['honed', 'quick'],
    play: { stance: 'honed', counters: { [FOCUS]: 2 } }
  })
  await toTab(page, 'Features')
  await page.getByRole('button', { name: 'Attack with Focus Cannon' }).click()
  const honed = tray(page).getByRole('button', { name: /^Honed/ })
  await honed.click()
  await tray(page).getByRole('button', { name: 'Roll', exact: true }).click()
  await expect(tray(page).getByRole('button', { name: /^It hits/ })).toHaveAttribute(
    'title',
    /^4d20/
  )
  await tray(page).getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('button', { name: 'Attack with Focus Cannon' })).toBeDisabled()
  await toTab(page, 'Play')
  await expect(page.getByRole('toolbar', { name: 'Focus: 0 of 6' })).toBeVisible()
})
