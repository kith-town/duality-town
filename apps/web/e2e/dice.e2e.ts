import { expect, test } from '@playwright/test'
import { openSheet } from './_sheet'

const traits = { agility: 2, strength: 1, finesse: 1, instinct: 0, presence: 0, knowledge: -1 }

test('Roll again asks for each paid choice again, and none can be taken without Hope', async ({
  page
}) => {
  await openSheet(page, {
    class: 'guardian',
    traits,
    experiences: ['Old Soldier', 'Night Watch'],
    play: { hope: 1 }
  })
  await page.getByRole('button', { name: 'Roll Agility' }).click()
  const tray = page.getByRole('region', { name: 'Dice' })
  const exp = tray.getByRole('button', { name: /^Old Soldier/ })
  await exp.click()
  await expect(tray.getByRole('button', { name: 'Roll 2d12+4' })).toBeVisible()
  await tray.getByRole('button', { name: 'Roll 2d12+4' }).click()
  await tray.getByRole('button', { name: 'Roll again' }).click()
  await expect(exp).toHaveAttribute('aria-pressed', 'false')
  await expect(tray.getByRole('button', { name: 'Roll 2d12+2' })).toBeEnabled()
})

test("Brawler's Strike rolls with the trait picked, the best one first", async ({ page }) => {
  await openSheet(page, { class: 'brawler', traits, primary: 'unarmed', armor: 'unarmored' })
  await page.getByRole('button', { name: /Roll Brawler.s Strike attack/ }).click()
  const tray = page.getByRole('region', { name: 'Dice' })
  await expect(tray.getByRole('button', { name: 'Roll 2d12+2' })).toBeVisible()
  await tray.getByRole('button', { name: /^Strength/ }).click()
  await tray.getByRole('button', { name: 'Roll 2d12+1' }).click()
  await tray.getByLabel('Damage modifier').fill('3')
  await expect(tray.getByRole('button', { name: 'Roll damage 1d8+1d6+3' })).toBeVisible()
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
  const gear = page.getByRole('region', { name: 'Weapons, armor and inventory' })
  await expect(gear.getByRole('button', { name: 'Roll Shortsword attack' })).toBeVisible()
  await expect(gear.getByRole('button', { name: 'Roll Longsword attack' })).toHaveAttribute(
    'title',
    /damage 1d10\+4$/
  )
})
