import { expect, test } from '@playwright/test'
import { openSheet } from './_sheet'

const traits = { agility: 0, strength: 2, finesse: 0, instinct: 1, presence: 1, knowledge: -1 }
const guardian = {
  class: 'guardian',
  subclass: 'stalwart',
  traits,
  armor: 'chainmail-armor',
  primary: 'battleaxe'
}

test('conditions sit under health and Gold under the weapons', async ({ page, isMobile }) => {
  await openSheet(page, guardian)
  const at = async (sel: string) => {
    const box = await page.locator(sel).boundingBox()
    return {
      x: Math.round(box?.x ?? 0),
      top: box?.y ?? 0,
      foot: (box?.y ?? 0) + (box?.height ?? 0)
    }
  }
  const health = await at('.grp-health')
  const conditions = await at('.vr-cond')
  const weapons = await at('.grp-weapons')
  const gold = await at('.vr-gold')
  const hope = await at('.grp-hope')
  expect(conditions.x).toBe(health.x)
  expect(conditions.top).toBeGreaterThan(health.foot)
  expect(gold.x).toBe(weapons.x)
  expect(gold.top).toBeGreaterThan(weapons.foot)
  // A phone: health, weapons, then Hope, each with its small box.
  if (isMobile) {
    expect(weapons.top).toBeGreaterThan(conditions.foot)
    expect(hope.top).toBeGreaterThan(gold.foot)
  } else expect(hope.top).toBe(health.top)
})

test('Gold is plain numbers until pressed', async ({ page }) => {
  await openSheet(page, { ...guardian, play: { gold: { handfuls: 4, bags: 2, chest: 0 } } })
  const sum = page.locator('.gold-sum')
  await expect(sum).toHaveText(/4 Handfuls\s*2 Bags\s*0 Chest/)
  await expect(page.locator('.gold')).toHaveCount(0)
  await sum.click()
  await page.getByRole('button', { name: 'Bags 3' }).click()
  await expect(sum).toContainText('3 Bags')
  await sum.click()
  await expect(page.locator('.gold')).toHaveCount(0)
})

test('a condition says what it does while it is on', async ({ page }) => {
  await openSheet(page, guardian)
  await expect(page.locator('.cond-means')).toHaveCount(0)
  await page.getByRole('button', { name: 'Restrained' }).click()
  await expect(page.locator('.cond-means')).toHaveText(/^Restrained: You can’t move/)
  await expect(page.locator('.cond-means a')).toHaveAttribute('href', '/rules/conditions/')
})

test('the Hope feature shows what it does, and says it again once paid for', async ({ page }) => {
  await openSheet(page, { ...guardian, play: { hope: 4, armor: 3 } })
  const cell = page.locator('.vr-feature')
  await expect(cell).toContainText('Clear 2 Armor Slots.')
  await cell.getByRole('button', { name: 'Spend 3 Hope: Frontline Tank' }).click()
  await expect(page.locator('.undo-toast')).toContainText('Frontline Tank: Clear 2 Armor Slots.')
  await expect(page.locator('.vr-armor')).toContainText('1/4')
})

test('a class’s own count is at hand in the top, the same one its card holds', async ({ page }) => {
  await openSheet(page, guardian)
  await page.getByRole('button', { name: 'Unstoppable Die: one more' }).click()
  await expect(page.locator('.class-res')).toContainText('1/4')
  await expect(page.locator('.scol-state')).toContainText(/Unstoppable Die\s*1\/4/)
})

test('a Beastform starts folded, tags what it changed and puts the weapons away', async ({
  page
}) => {
  await openSheet(page, {
    class: 'druid',
    traits,
    primary: 'shortstaff',
    secondary: 'round-shield',
    play: { beastform: 'agile-scout' }
  })
  const box = page.locator('.grp-weapons')
  const cards = box.locator('.pcard').filter({ visible: true })
  await expect(cards).toHaveCount(1)
  await expect(cards).toHaveClass(/shut/)
  await expect(box).toContainText('Advantage on deceive, locate, sneak')
  await expect(box).toContainText('Shortstaff and Round Shield can’t be used in this form.')
  await expect(page.locator('.vr-evasion .beast-tag')).toBeVisible()
  await expect(page.locator('.tstat', { hasText: 'Agility' }).locator('.beast-tag')).toBeVisible()
  await expect(page.locator('.beast-tag')).toHaveCount(2)
  // Paper keeps what the character owns.
  await page.emulateMedia({ media: 'print' })
  await expect(box).toContainText('Shortstaff')
  await expect(cards).toHaveCount(3)
})
