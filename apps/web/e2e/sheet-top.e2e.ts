import { expect, type Locator, test } from '@playwright/test'
import { marks, openSheet, toTab } from './_sheet'

/** What you mark, on the dark half, and the numbers you read first on the light one. */

const traits = { agility: 0, strength: 2, finesse: 0, instinct: 1, presence: 1, knowledge: -1 }
const guardian = {
  class: 'guardian',
  subclass: 'stalwart',
  traits,
  armor: 'chainmail-armor',
  primary: 'battleaxe'
}

/** Where the name and the picture are: a phone's sheet has them over its tabs. */
const who = (phone: boolean) => (phone ? '.ph-who' : '.half-dark .who')

const middle = async (part: Locator) => {
  const box = await part.boundingBox()
  return (box?.x ?? 0) + (box?.width ?? 0) / 2
}

test('the dark half runs from who they are to what they spend, with room for their picture', async ({
  page,
  isMobile
}) => {
  await openSheet(page, guardian)
  const at = (sel: string) => page.locator(`.half-dark ${sel}`).first().boundingBox()
  const order = [
    '.who',
    '.guard',
    '.thresholds',
    '.vital-hp',
    '.vital-stress',
    '.conds',
    '.vital-hope',
    '.hope-feature',
    '.vital-dot'
  ]
  const boxes = await Promise.all(order.map(at))
  boxes.slice(1).forEach((b, i) => {
    const before = boxes[i]
    expect(b?.y, order[i + 1]).toBeGreaterThanOrEqual((before?.y ?? 0) + (before?.height ?? 0) - 1)
  })
  // Beside the name, until there is a picture: the way to add one.
  await expect(
    page.locator(who(isMobile)).getByRole('button', { name: 'Add artwork' })
  ).toBeVisible()
})

test('the picture a player adds stands beside the name, and changes on the Story page', async ({
  page,
  isMobile
}) => {
  await openSheet(page, { ...guardian, name: 'Brannoc' })
  const file = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 60, height: 80 })
    return canvas.toDataURL('image/png')
  })
  await page.locator(`${who(isMobile)} input[type="file"]`).setInputFiles({
    name: 'brannoc.png',
    mimeType: 'image/png',
    buffer: Buffer.from(file.split(',')[1] ?? '', 'base64')
  })
  const picture = page.locator(who(isMobile)).getByRole('img', { name: 'Artwork of Brannoc' })
  await expect(picture).toBeVisible()
  const name = await page.getByRole('heading', { name: 'Brannoc' }).boundingBox()
  const art = await picture.boundingBox()
  // Before the name; on a phone, small, at the end of its row.
  const [first, then] = isMobile ? [name, art] : [art, name]
  expect((first?.x ?? 0) + (first?.width ?? 0)).toBeLessThanOrEqual(then?.x ?? 0)
  await expect(page.getByRole('button', { name: 'Remove the artwork of Brannoc' })).toHaveCount(0)
  await toTab(page, 'Story')
  await expect(picture).toBeVisible()
  await page.getByRole('button', { name: 'Remove the artwork of Brannoc' }).click()
  await expect(picture).toHaveCount(0)
  await expect(
    page.locator(who(isMobile)).getByRole('button', { name: 'Add artwork' })
  ).toBeVisible()
})

test('a number stands centred over its name, and a trait says what it is rolled for', async ({
  page
}) => {
  await openSheet(page, { ...guardian, class: 'wizard', subclass: 'school-of-war' })
  const figures = page.locator('.halves .figure')
  await expect(figures).toHaveCount(7)
  for (const figure of await figures.all()) {
    const number = figure.locator('.num')
    const name = figure.locator('.figure-name')
    expect(Math.abs((await middle(number)) - (await middle(name)))).toBeLessThan(1.5)
    const [over, under] = [await number.boundingBox(), await name.boundingBox()]
    expect(over?.y).toBeLessThan(under?.y ?? 0)
  }
  await expect(page.locator('.trait-row .figure', { hasText: 'Agility' })).toContainText(
    /sprint, leap, maneuver/i
  )
  // The trait a class casts with is marked in its own box, which is no taller than the rest.
  const cast = page.locator('.trait-row .figure', { hasText: 'Knowledge' })
  await expect(cast.locator('.cast-spark')).toBeVisible()
  await expect(cast.locator('.figure-tag')).toBeHidden()
  await expect(page.locator('.cast-spark')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Roll Knowledge −1, Spellcast' })).toBeVisible()
  const words = (n: string) =>
    page.locator('.trait-row .figure', { hasText: n }).locator('small').boundingBox()
  expect((await words('Knowledge'))?.y).toBe((await words('Presence'))?.y)
})

test('the armor worn shows its own numbers on hover, or on a press', async ({ page, isMobile }) => {
  await openSheet(page, { ...guardian, level: 3 })
  const note = page.locator('.tell-note')
  const own = async (name: Locator) => {
    await (isMobile ? name.click() : name.hover())
    await expect(note).toContainText('Chainmail Armor')
    await expect(note.locator('li')).toHaveText([
      '4 Base Armor Score',
      '7 Base Major threshold',
      '15 Base Severe threshold'
    ])
    await expect(note).toContainText('Heavy: −1 to Evasion')
  }
  await own(page.locator('.vital-armor').getByRole('button', { name: 'Chainmail', exact: true }))
  await toTab(page, 'Gear')
  await expect(note).toHaveCount(0)
  await own(page.locator('.wear').getByRole('button', { name: 'Chainmail Armor' }))
})

test('a character without armor says so', async ({ page }) => {
  await openSheet(page, { ...guardian, armor: 'unarmored' })
  const armor = page.locator('.vital-armor')
  await expect(armor).toContainText('Unarmored')
  await expect(armor).toContainText('No Armor Slots')
  await toTab(page, 'Gear')
  await expect(page.getByRole('link', { name: 'Change armor' })).toBeVisible()
})

test('Bare Bones is named as what sets the numbers of who wears no armor', async ({ page }) => {
  await openSheet(page, { ...guardian, armor: 'unarmored', cards: ['bare-bones'] })
  await expect(page.locator('.vital-armor .of')).toHaveText('Bare Bones')
  await expect(marks(page, 'Armor Slots')).toBeVisible()
})

test('Gold shows its marks and counts, with nothing to open', async ({ page }) => {
  await openSheet(page, { ...guardian, play: { gold: { handfuls: 4, bags: 2, chest: 0 } } })
  await toTab(page, 'Gear')
  const gold = page.locator('.gold-box')
  await expect(gold).toContainText(/4\s*Handfuls\s*2\s*Bags\s*0\s*Chest/)
  await gold.getByRole('button', { name: 'Bags 3' }).click()
  await expect(gold).toContainText(/3\s*Bags/)
})

test('a condition says what it does while it is on', async ({ page }) => {
  await openSheet(page, guardian)
  const conditions = page.locator('.conds')
  await expect(conditions.locator('.says')).toHaveCount(0)
  await conditions.getByRole('button', { name: 'Restrained' }).click()
  await expect(conditions.locator('.says')).toHaveText(/^Restrained characters can’t move/)
  await expect(conditions.locator('.says a')).toHaveAttribute('href', '/rules/conditions/')
})

test('the Hope feature shows what it does, and says it again once paid for', async ({ page }) => {
  await openSheet(page, { ...guardian, play: { hope: 4, armor: 3 } })
  const feature = page.locator('.hope-feature')
  await expect(feature).toContainText('Clear 2 Armor Slots.')
  await feature.getByRole('button', { name: 'Spend 3 Hope: Frontline Tank' }).click()
  await expect(page.locator('.undo-toast')).toContainText('Frontline Tank: Clear 2 Armor Slots.')
  await expect(marks(page, 'Armor Slots')).toHaveAccessibleName('Armor Slots: 1 of 4')
  await expect(marks(page, 'Hope')).toHaveAccessibleName('Hope: 1 of 6')
})

test('what a class counts is marked in one place, with its rule in a note', async ({
  page,
  isMobile
}) => {
  await openSheet(page, guardian)
  await page.getByRole('button', { name: 'Unstoppable Die 1' }).click()
  await expect(marks(page, 'Unstoppable Die')).toHaveAccessibleName('Unstoppable Die: 1 of 4')
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await page.locator('.vital-dot h2 .tell').click()
  await expect(page.locator('.tell-note')).toContainText('Once per long rest')
  await toTab(page, 'Features')
  await expect(page.getByRole('toolbar', { name: /^Unstoppable Die/ })).toHaveCount(
    isMobile ? 0 : 1
  )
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
  const weapons = page.locator('.weapons')
  const blocks = weapons.locator('.wp').filter({ visible: true })
  await expect(blocks).toHaveCount(1)
  await expect(weapons).toContainText('Drop out of Beastform')
  await expect(weapons).toContainText('Advantage on deceive, locate, sneak')
  await expect(weapons).toContainText('Shortstaff and Round Shield can’t be used in this form.')
  await expect(page.locator('.evasion .beast-tag')).toBeVisible()
  await expect(
    page.locator('.trait-row .figure', { hasText: 'Agility' }).locator('.beast-tag')
  ).toBeVisible()
  await expect(page.locator('.beast-tag')).toHaveCount(2)
  // Paper keeps what the character owns.
  await page.emulateMedia({ media: 'print' })
  await expect(blocks).toHaveCount(3)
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
              const words = (part: Element) => {
                const range = document.createRange()
                range.selectNodeContents(part)
                return range.getBoundingClientRect()
              }
              // Name and number, left to right: none over the next in its row, all on the rail.
              const parts = [...rail.querySelectorAll('.th-num, .th-band')].map(part => ({
                text: part.textContent,
                at: words(part)
              }))
              return parts.flatMap(({ text, at }, i) => {
                const next = parts[i + 1]?.at
                const last = !next || next.top > at.bottom ? end : next.left
                return at.right <= last ? [] : [text]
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
  await toTab(page, 'Gear')
  for (const width of [320, 390, 640, 720, 768, 1024]) {
    await page.setViewportSize({ width, height: 876 })
    await expect
      .poll(
        () =>
          page.locator('.gold-box').evaluate(box => {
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
