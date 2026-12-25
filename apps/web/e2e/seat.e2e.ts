import { expect, test } from '@playwright/test'
import { sitAtTable } from './_seat'
import { marks, toTab, undoLast } from './_sheet'
import { buildBard } from './_wizard'

/** A player's way between their campaign and their own sheet. */

/** A sheet's pages outside a campaign. */
const OWN = ['Play', 'Features', 'Gear', 'Story', 'Log']

test('a finished sheet offers its campaign, then names it and its Fear', async ({ page }) => {
  await buildBard(page)
  const sheet = new URL(page.url()).pathname.replace(/(\/c\/[^/]+\/).*/, '$1')
  // It still carries a campaign its GM has since deleted.
  await page.evaluate(() => {
    const key = 'duality.characters.v1'
    const all = JSON.parse(localStorage.getItem(key) ?? '[]')
    const campaign = { id: 'old', table: 'old', name: 'Old', rules: { on: [], homebrew: [] } }
    localStorage.setItem(key, JSON.stringify(all.map((c: object) => ({ ...c, campaign }))))
  })
  const table = await sitAtTable(page, null)
  table.suggestions = [{ id: 's1', to: 'me', at: 1, marks: { hp: 2 } }]
  await page.goto(sheet)
  await expect(page.getByText('The Witherwild is waiting for your character.')).toBeVisible()
  await page.getByRole('button', { name: /^Play .* there$/ }).click()
  await expect(page.getByText('is waiting for your character')).toHaveCount(0)

  // The last suggestion applied leaves its Undo, and the room hears the mark from here on.
  const marked = () => (table.seats[0]?.character as { play: { hp: number } } | undefined)?.play.hp
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect.poll(marked).toBe(2)
  await page.locator('.undo-toast').getByRole('button', { name: 'Undo' }).click()
  await expect.poll(marked).toBe(0)

  // Every Hit Point marked: the campaign's page only reads them, and leads back to the death moves.
  await marks(page, 'Hit Points').getByRole('button').last().click()
  await page.getByRole('link', { name: 'The Witherwild, Fear 3' }).click()
  await expect(page).toHaveURL(/\/campaigns\/t\/e2e\/$/)
  await expect(page.getByRole('heading', { name: 'The Witherwild' })).toBeVisible()
  const said = page.getByRole('link', { name: 'Make a death move on your sheet' })
  await expect(said).toBeVisible()
  await expect(page.locator('.party-card').getByRole('button')).toHaveCount(0)
  await said.click()
  await expect(page.getByRole('button', { name: 'Make a death move' })).toBeVisible()

  // The Builder's list names the campaign beside the character, and leads there.
  await page.goto('/build/')
  await page.locator('.roster-camp').getByRole('link', { name: 'The Witherwild' }).click()
  await expect(page).toHaveURL(/\/campaigns\/t\/e2e\/$/)
})

test('a player with no character for a campaign can make one from it', async ({ page }) => {
  await sitAtTable(page, null)
  await page.goto('/campaigns/t/e2e/')
  await page.getByRole('link', { name: 'New character for The Witherwild' }).click()
  await expect(page).toHaveURL(/\/build\/c\/[^/]+\/build\//)
})

test('someone who only plays sees their campaigns first', async ({ page }) => {
  await sitAtTable(page, null)
  await page.goto('/campaigns/')
  await expect(page.getByRole('heading', { level: 2 }).first()).toContainText('play in')
  await expect(page.locator('.camp-steps')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'New campaign' }).first()).toBeVisible()
})

test('in a campaign the sheet gains a Party tab and nothing else, wherever it is opened', async ({
  page,
  isMobile
}) => {
  await buildBard(page)
  const own = new URL(page.url()).pathname.replace(/(\/c\/[^/]+\/).*/, '$1')
  const pages = page.getByRole('navigation', { name: 'Sheet pages' })
  await page.goto(own)
  await expect(pages.getByRole('link')).toHaveText(OWN)
  const character = await page.evaluate(
    () => JSON.parse(localStorage.getItem('duality.characters.v1') ?? '[]')[0]
  )
  const table = await sitAtTable(page, { ...character, id: 'ally', name: 'Petra' })
  if (table.seats[0]) table.seats[0].character = character

  // The player's own sheet, and the same one from the campaign's pages.
  for (const sheet of [own, '/campaigns/t/e2e/pc/me/']) {
    await page.goto(sheet)
    await expect(pages.getByRole('link')).toHaveText([...OWN, 'Party'])
    await expect(page.locator('.party-pane')).toHaveCount(0)
    await pages.getByRole('link', { name: 'Party' }).click()
    await expect(page).toHaveURL(new RegExp(`${sheet}party/$`))
    await expect(page.locator('.party-pane')).toContainText('Petra')
    // Beside it; on a phone the marks in full are Play's.
    await expect(page.locator('.half-dark')).toBeVisible({ visible: !isMobile })
  }
})

test('what the GM suggests stands at the top of the sheet, on every tab, and floats over nothing', async ({
  page,
  isMobile
}) => {
  await buildBard(page)
  const sheet = new URL(page.url()).pathname.replace(/(\/c\/[^/]+\/).*/, '$1')
  const character = await page.evaluate(
    () => JSON.parse(localStorage.getItem('duality.characters.v1') ?? '[]')[0]
  )
  const table = await sitAtTable(page, null)
  if (table.seats[0]) table.seats[0].character = character
  table.suggestions = [{ id: 's1', to: 'me', at: 1, note: 'The lamp goes out.' }]
  await page.goto(sheet)
  await expect(page.getByText('The lamp goes out.')).toBeVisible()
  // Over the marks and the page alike.
  const top = async (at: string) => (await page.locator(at).first().boundingBox())?.y ?? 0
  const list = page.getByRole('region', { name: 'Suggestions from your GM' })
  if (isMobile) expect(await top('.suggest.mine')).toBeLessThan(await top('.half-dark .stay'))
  await toTab(page, 'Gear')
  await expect(list).toHaveCount(1)
  await expect(list).toBeInViewport()
  await toTab(page, 'Play')
  // Applied, its Undo is the one on offer.
  await marks(page, 'Hit Points').getByRole('button', { name: 'Hit Points 2' }).click()
  await expect(page.locator('.undo-toast:not(.empty)')).toContainText('Marked 2 Hit Points')
  await list.getByRole('button', { name: 'Turn down' }).click()
  await undoLast(page)
  await expect(marks(page, 'Hit Points')).toHaveAccessibleName(/^Hit Points: 0 of/)
})

test('on someone else’s sheet, who may change it and the GM’s button are one row over the marks', async ({
  page,
  isMobile
}) => {
  await buildBard(page)
  const character = await page.evaluate(
    () => JSON.parse(localStorage.getItem('duality.characters.v1') ?? '[]')[0]
  )
  const table = await sitAtTable(page, { ...character, id: 'ally', name: 'Petra' })
  table.you.role = 'gm'
  await page.goto('/campaigns/t/e2e/pc/friend/')
  const row = page.locator('.lead-row')
  await expect(row).toContainText('Only Rowan can change this sheet.')
  const button = row.getByRole('button', { name: 'Suggest a change' })
  const [strip, name] = await Promise.all([
    page.locator('.sheet-lead').boundingBox(),
    // On a phone the name and the tabs come first.
    page.locator(isMobile ? '.half-dark .stay' : '.half-dark h1').boundingBox()
  ])
  expect((strip?.y ?? 0) + (strip?.height ?? 0)).toBeLessThanOrEqual(name?.y ?? 0)
  await button.click()
  await expect(page.locator('.sheet-lead .suggest-form')).toBeVisible()
})

test('a GM at the players’ address is one press from the campaign', async ({ page }) => {
  const table = await sitAtTable(page, null)
  table.you = { accountId: 'gm', role: 'gm' }
  await page.route('**/api/tables/', route =>
    route.fulfill({
      json: {
        tables: [
          { id: 'e2e', name: table.name, role: 'gm', gmName: 'Marlowe', campaignId: 'gms-own' }
        ]
      }
    })
  )
  await page.goto('/campaigns/t/e2e/')
  await expect(page.getByRole('link', { name: 'Open The Witherwild' })).toHaveAttribute(
    'href',
    /\/campaigns\/g\/gms-own\/$/
  )
})
