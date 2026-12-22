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

test('Gold shows its marks and counts, with nothing to open', async ({ page }) => {
  await openSheet(page, { ...guardian, play: { gold: { handfuls: 4, bags: 2, chest: 0 } } })
  const gold = page.locator('.vr-gold')
  await expect(gold).toContainText(/4 Handfuls\s*2 Bags\s*0 Chest/)
  await gold.getByRole('button', { name: 'Bags 3' }).click()
  await expect(gold).toContainText('3 Bags')
})

test('armor sits with Evasion and Hit Points, and nothing in the top folds', async ({ page }) => {
  await openSheet(page, { ...guardian, primary: 'mace', secondary: 'tower-shield' })
  const health = page.locator('.grp-health')
  for (const part of ['.vr-evasion', '.vr-armor', '.thresholds', '.vr-hp'])
    await expect(health.locator(part)).toBeVisible()
  await expect(health.locator('.pcard')).toContainText('Heavy. −1 to Evasion')
  await expect(page.locator('.grp-weapons')).toContainText('Barrier. +2 to Armor Score')
  await expect(page.locator('[slot="stats"] .pcard-fold')).toHaveCount(0)
  await expect(page.locator('st-sheet-columns')).not.toContainText('Chainmail Armor')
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

test('a Beastform shows in full, tags what it changed and puts the weapons away', async ({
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
  await expect(cards).toContainText('Drop out of Beastform')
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

for (const [bands, on] of [
  [3, []],
  [4, ['core.massive']]
] as const)
  test(`${bands} damage bands keep their words clear of the arrows at every width`, async ({
    page
  }) => {
    // The widest numbers the SRD's armor gives: 20, 50 and, for Massive, 100.
    const campaign = { id: 'g1', name: 'Umbra', rules: { on, homebrew: [] } }
    await openSheet(page, { ...guardian, level: 10, armor: 'savior-chainmail', campaign })
    await expect(page.locator('.th-band')).toHaveCount(bands)
    for (const width of [320, 360, 390, 640, 700, 740, 768, 1000, 1024, 1150, 1440]) {
      await page.setViewportSize({ width, height: 876 })
      await expect
        .poll(
          () =>
            page.locator('.thresholds').evaluate(rail => {
              const end = rail.getBoundingClientRect().right + 0.5
              const notch = Number.parseFloat(getComputedStyle(rail).getPropertyValue('--d'))
              return [...rail.querySelectorAll('.th-band')].flatMap((band, i, all) => {
                const box = band.getBoundingClientRect()
                const words = document.createRange()
                words.selectNodeContents(band)
                const text = words.getBoundingClientRect()
                const right = Math.min(end, box.right - (i < all.length - 1 ? notch : 0))
                const fits = text.left >= box.left + (i ? notch : 0) && text.right <= right
                return fits && box.right <= end ? [] : [band.textContent]
              })
            }),
          { message: `at ${width}px` }
        )
        .toEqual([])
    }
  })

test('Gold’s marks stay in their box on a touch screen, at every width', async ({
  page,
  isMobile
}) => {
  test.skip(!isMobile, 'marks are finger-sized on touch screens only')
  await openSheet(page, guardian)
  for (const width of [320, 390, 640, 720, 768, 1024]) {
    await page.setViewportSize({ width, height: 876 })
    await expect
      .poll(
        () =>
          page.locator('.vr-gold').evaluate(box => {
            const { left, right } = box.getBoundingClientRect()
            return [...box.querySelectorAll('button')].filter(mark => {
              const at = mark.getBoundingClientRect()
              return at.left < left || at.right > right
            }).length
          }),
        { message: `at ${width}px` }
      )
      .toBe(0)
  }
})
