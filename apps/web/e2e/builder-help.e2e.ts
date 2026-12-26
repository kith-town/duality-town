import { expect, type Page, test } from '@playwright/test'
import { openSheet } from './_sheet'
import { buildBard, next, wizard } from './_wizard'

/** What the builder says as you go: what is missing, what a pick replaced, and the way back. */

const left = (page: Page) => page.locator('.wz-left')
const toast = (page: Page) => page.locator('.wz-toast')
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('duality.characters.v1') ?? '[]'))

async function start(page: Page) {
  await page.goto('/build/')
  await page.getByRole('button', { name: 'New character' }).click()
}

test('a page says what it still needs, and goes there', async ({ page }) => {
  await start(page)
  await wizard(page)
    .getByRole('button', { name: /^Seraph/ })
    .first()
    .click()
  await wizard(page).getByRole('button', { name: 'Select Seraph' }).click()
  // The one thing left on the page is what the bar offers next, and has the focus.
  const on = page.locator('.wz-nav').getByRole('button', { name: 'Choose a subclass' })
  await expect(page.locator('.wz-chosen')).toHaveText('Seraph chosen')
  await expect(on).toBeFocused()
  await on.click()
  await expect(wizard(page).locator('.wz-subs-head')).toBeInViewport()
  await wizard(page).getByRole('button', { name: 'Select Divine Wielder' }).click()
  await expect(page.locator('.wz-chosen')).toHaveText('Seraph, Divine Wielder ✓')
  await expect(left(page)).toHaveCount(0)

  // Potion is below the armors, and behind the armor being read.
  await page
    .locator('.wz-rail')
    .getByRole('link', { name: /Armor and pack/ })
    .click()
  await expect(left(page)).toContainText('armor, potion, class item')
  await wizard(page)
    .getByRole('button', { name: /^Leather Armor/ })
    .click()
  await wizard(page).getByRole('button', { name: 'Select Leather Armor' }).click()
  await expect(left(page)).toContainText('potion, class item')
  await left(page).getByRole('button', { name: 'potion' }).click()
  const potion = wizard(page).getByRole('button', { name: /^Minor Health Potion/ })
  await expect(potion).toBeInViewport()
  await expect(potion).toBeFocused()
  await potion.click()
  await expect(left(page)).toHaveText('Still to choose here: class item')
})

test('an unfinished sheet names what is missing and links to it', async ({ page }) => {
  await openSheet(page, { class: 'seraph', subclass: 'divine-wielder', ancestry: 'elf' })
  const notice = page.locator('.notice', { hasText: 'not finished' })
  await expect(notice.getByRole('link', { name: 'community' })).toBeVisible()
  await notice.getByRole('link', { name: 'Keep building' }).click()
  await expect(page).toHaveURL(/\/build\/community\/$/)
})

test('Back closes the entry being read', async ({ page }) => {
  await start(page)
  const url = page.url()
  await wizard(page).getByRole('button', { name: /^Bard/ }).first().click()
  await expect(wizard(page).getByRole('button', { name: 'Select Troubadour' })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(url)
  await expect(wizard(page).getByRole('button', { name: /^Guardian/ })).toBeVisible()
  await expect(wizard(page).getByRole('button', { name: /^Bard/ })).toBeFocused()
  // The way back on the page leaves no spare step behind it.
  await wizard(page).getByRole('button', { name: /^Bard/ }).first().click()
  await wizard(page)
    .getByRole('button', { name: /^‹ Back/ })
    .click()
  await expect(wizard(page).getByRole('button', { name: /^Guardian/ })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/build\/$/)
})

test('Escape closes a note, then the entry it was read in', async ({ page }) => {
  await start(page)
  await wizard(page).getByRole('button', { name: /^Bard/ }).first().click()
  const select = wizard(page).getByRole('button', { name: 'Select Troubadour' })
  await wizard(page).getByRole('button', { name: 'Make a Scene' }).click()
  await expect(page.locator('.tell-note')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.tell-note')).toHaveCount(0)
  await expect(select).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(select).toHaveCount(0)
})

test('the keyboard keeps its place when the button it pressed goes', async ({ page }) => {
  await start(page)
  await next(page, 'Ancestry')
  const onward = wizard(page).getByRole('link', { name: /Community/ })
  await wizard(page).getByRole('button', { name: /^Elf/ }).first().click()
  await wizard(page).getByRole('button', { name: 'Select Elf' }).press('Enter')
  await expect(onward).toBeFocused()

  // One feature of another ancestry, then its other: whole again, and both buttons are gone.
  await wizard(page)
    .getByRole('button', { name: /^‹ Back/ })
    .click()
  await wizard(page)
    .getByRole('button', { name: /^Dwarf/ })
    .first()
    .click()
  const takeOne = wizard(page).getByRole('button', { name: 'Take only this feature' })
  await takeOne.first().press('Enter')
  await expect(takeOne).toHaveCount(1)
  await takeOne.press('Enter')
  await expect(onward).toBeFocused()

  await next(page, 'Community')
  await next(page, 'Transformation')
  await next(page, 'Traits')
  await wizard(page).getByRole('button', { name: 'Use the outlined ones' }).first().click()
  await wizard(page).getByRole('button', { name: 'Clear' }).press('Enter')
  await expect(wizard(page).getByRole('img', { name: /^Left to give: \+2/ })).toBeFocused()
  // Pressed again, it takes nothing: the way back is still there.
  await page.keyboard.press('Enter')
  await toast(page).getByRole('button', { name: 'Undo' }).click()
  await expect(wizard(page).getByRole('button', { name: 'Suggested ✓' })).toBeVisible()
})

test('a new character is saved once something is chosen', async ({ page }) => {
  await start(page)
  await expect(wizard(page)).toBeVisible()
  // Its address holds over a reload, and nothing is in the list.
  const url = page.url()
  await page.reload()
  await expect(page).toHaveURL(url)
  await expect(wizard(page)).toBeVisible()
  expect(await saved(page)).toHaveLength(0)
  await page.goto('/build/')
  await page.getByRole('button', { name: 'New character' }).click()
  await expect(wizard(page)).toBeVisible()
  expect(await saved(page)).toHaveLength(0)
  await wizard(page).getByRole('button', { name: /^Bard/ }).first().click()
  await wizard(page).getByRole('button', { name: 'Select Troubadour' }).click()
  await page.goto('/build/')
  await page.getByRole('button', { name: 'New character' }).click()
  await expect(wizard(page)).toBeVisible()
  expect(await saved(page)).toHaveLength(1)
})

test('a class page starts a character of that class', async ({ page }) => {
  await page.goto('/classes/assassin/')
  await page.getByRole('link', { name: 'Build an Assassin' }).click()
  await expect(page).toHaveURL(/\/build\/c\/[^/]+\/build\/$/)
  await expect(left(page)).toContainText('subclass')
  expect(await saved(page)).toHaveLength(0)
  await left(page).getByRole('button', { name: 'subclass' }).click()
  await wizard(page).getByRole('button', { name: 'Select Poisoners Guild' }).click()
  const all = await saved(page)
  expect(all).toHaveLength(1)
  expect(all[0].class).toBe('assassin')
})

test('a third card or Experience says which it replaced, and can be undone', async ({ page }) => {
  await buildBard(page)
  await wizard(page).getByRole('button', { name: 'Select Inspirational Words' }).click()
  await expect(toast(page)).toContainText('Inspirational Words replaced Enrapture.')
  await toast(page).getByRole('button', { name: 'Undo' }).click()
  expect((await saved(page))[0].cards).toEqual(['enrapture', 'book-of-ava'])

  await page
    .locator('.wz-rail')
    .getByRole('link', { name: /Experiences/ })
    .click()
  await wizard(page).getByRole('button', { name: 'Blacksmith', exact: true }).click()
  await expect(toast(page)).toContainText('“Blacksmith” replaced “Wandering Minstrel”.')
  // Typing after it takes the old way back away, and the missing one is the one filled in.
  const second = wizard(page).getByRole('textbox', { name: 'Second Experience' })
  await second.fill('')
  await expect(toast(page).getByRole('button', { name: 'Undo' })).toHaveCount(0)
  await left(page).getByRole('button', { name: '1 more Experience' }).click()
  await expect(second).toBeFocused()
})

test('a class with no Spellcast trait is told about magic weapons', async ({ page }) => {
  await openSheet(page, { class: 'warrior', subclass: 'call-of-the-brave' })
  await page.goto('/build/c/e2e-sheet/build/primary/')
  await wizard(page)
    .getByRole('button', { name: /^Wand.*Needs a Spellcast trait/ })
    .click()
  await expect(wizard(page)).toContainText(
    'Magic weapons need a Spellcast trait. A Warrior has none.'
  )
  await expect(wizard(page).getByRole('button', { name: /^Select \w/ })).toBeVisible()
})

test('Story says the character is done, where it is kept, and asks for a name', async ({
  page
}) => {
  await buildBard(page)
  await next(page, 'Story')
  const done = wizard(page).locator('.wz-finished')
  await expect(done).toContainText('saved in this browser')
  await done.getByRole('button', { name: 'Name them' }).click()
  await page.keyboard.type('Wren')
  await expect(page.getByRole('textbox', { name: 'Character name' })).toHaveValue('Wren')
  await expect(done).not.toContainText('need a name')
})

test('the newest level is undone from the Log, and Edit says where', async ({ page }) => {
  await buildBard(page)
  const id = (await saved(page))[0].id
  await page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('duality.characters.v1') ?? '[]')
    list[0].levels = [
      {
        advancements: [
          { kind: 'hp', tier: 2 },
          { kind: 'stress', tier: 2 }
        ],
        card: null
      }
    ]
    localStorage.setItem('duality.characters.v1', JSON.stringify(list))
  })
  await page.goto(`/build/c/${id}/build/`)
  await page.getByRole('link', { name: 'undo it in the Log' }).click()
  await page.getByRole('button', { name: 'Undo level 2' }).click()
  await page.getByRole('button', { name: 'Undo level 2' }).click()
  await expect(page.getByText('No level-ups yet.')).toBeVisible()
})
