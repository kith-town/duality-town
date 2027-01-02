import { expect, test } from '@playwright/test'
import { savedList } from './_saved'
import { sitAtTable } from './_seat'
import { marks, toTab } from './_sheet'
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
  await sitAtTable(page, null)
  await page.goto(sheet)
  await expect(page.getByText('The Witherwild is waiting for your character.')).toBeVisible()
  await page.getByRole('button', { name: /^Play .* there$/ }).click()
  await expect(page.getByText('is waiting for your character')).toHaveCount(0)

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

test('the GM edits a player’s sheet on a press, and the Log says what they changed', async ({
  page,
  isMobile
}) => {
  await buildBard(page)
  const character = await page.evaluate(
    () => JSON.parse(localStorage.getItem('duality.characters.v1') ?? '[]')[0]
  )
  let item = { ...character, id: 'ally', name: 'Petra', updatedAt: 10 }
  const edits: object[] = []
  const table = await sitAtTable(page, item)
  table.you.role = 'gm'
  await page.route('**/api/tables/e2e/sheets/friend/', async route => {
    const ops = route.request().postDataJSON()?.ops as { id: string; patch: object }[] | undefined
    for (const op of ops ?? []) {
      const before = item.play
      item = { ...item, ...op.patch, updatedAt: item.updatedAt + 1 }
      edits.unshift({
        ...{ _id: `${op.id}:play`, field: 'play', before, after: item.play },
        ...{ ts: Date.now(), kind: 'manual', source: 'gm-edit', state: 'applied' }
      })
    }
    await route.fulfill({ json: ops ? { items: [item], edits } : { item, edits } })
  })
  await page.goto('/campaigns/t/e2e/pc/friend/')

  // One row over the marks; on a phone the name and the tabs come first.
  const row = page.locator('.lead-row')
  await expect(row).toContainText('as a GM edit')
  const [strip, name] = await Promise.all([
    page.locator('.sheet-lead').boundingBox(),
    page.locator(isMobile ? '.half-dark .stay' : '.half-dark h1').boundingBox()
  ])
  expect((strip?.y ?? 0) + (strip?.height ?? 0)).toBeLessThanOrEqual(name?.y ?? 0)
  const hitPoints = marks(page, 'Hit Points')
  await expect(hitPoints.getByRole('button').first()).toBeDisabled()

  await row.getByRole('button', { name: 'GM edit' }).click()
  await hitPoints.getByRole('button', { name: 'Hit Points 2' }).click()
  await expect(row).toContainText('Saved')
  expect(item.play.hp).toBe(2)
  // The dice, the rest and the Builder stay the player's.
  await expect(page.getByRole('button', { name: /^(Roll|Rest|Share|Attack)\b/ })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Level up' })).toHaveCount(0)
  await toTab(page, 'Story')
  await expect(page.getByRole('textbox', { name: 'Notes' })).toHaveCount(0)
  await toTab(page, 'Log')
  await expect(page.locator('.sheet-log')).toContainText('GM edits')
  await expect(page.locator('.sheet-log')).toContainText('Marked 2 Hit Points')
  await row.getByRole('button', { name: 'Done' }).click()
  await expect(row.getByRole('button', { name: 'GM edit' })).toBeVisible()
  // Nothing of it is in the GM's own list.
  const own = await page.evaluate(() => localStorage.getItem('duality.characters.v1'))
  expect(own).not.toContain('Petra')
})

test('the GM rolls and rests for a player who is out', async ({ page }) => {
  await buildBard(page)
  const character = await page.evaluate(
    () => JSON.parse(localStorage.getItem('duality.characters.v1') ?? '[]')[0]
  )
  const item = { ...character, id: 'ally', name: 'Petra', updatedAt: 10 }
  // The GM has started a session since Petra's player last looked.
  item.play = { ...item.play, used: ['session:tag-team#0'], sessions: { e2e: 1 } }
  const table = await sitAtTable(page, item)
  table.session = 2
  table.you = { accountId: 'gm', role: 'gm' }
  const sheet = '**/api/tables/e2e/sheets/friend/'
  await page.route(sheet, route => {
    const ops = route.request().postDataJSON()?.ops as { patch: object }[] | undefined
    for (const op of ops ?? []) Object.assign(item, op.patch, { updatedAt: item.updatedAt + 1 })
    return route.fulfill({ json: ops ? { items: [item], edits: [] } : { item, edits: [] } })
  })
  let out = false
  await page.route(`${sheet}out/`, route => {
    out = route.request().postDataJSON()?.out ?? out
    return route.fulfill({ json: { out, byHand: true } })
  })
  const rolled: { roll: { who: string } }[] = []
  await page.route(`${sheet}roll/`, route => {
    rolled.push(route.request().postDataJSON())
    return route.fulfill(
      rolled.length === 1
        ? { json: {} }
        : { status: 409, json: { errorMessage: 'They aren’t out' } }
    )
  })
  await page.goto('/campaigns/t/e2e/pc/friend/')
  const row = page.locator('.lead-row')
  const dice = page.getByRole('button', { name: /^(Roll|Rest)\b/ })
  await row.getByRole('button', { name: 'Out today' }).click()
  await expect(row).toContainText('Rowan is out.')
  await expect(dice).toHaveCount(0)
  await row.getByRole('button', { name: 'GM edit' }).click()
  await expect(page.getByRole('link', { name: 'Level up' })).toHaveCount(0)
  await expect.poll(() => item.play).toMatchObject({ used: [], sessions: { e2e: 2 } })

  await page.getByRole('button', { name: 'Rest', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Start a new session' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Take the short rest' }).click()
  await page.getByRole('button', { name: 'Done' }).last().click()
  await expect.poll(() => item.play.shortRests).toBe(1)

  await page.getByRole('button', { name: /^Roll Agility/ }).click()
  const tray = page.getByRole('region', { name: 'Dice' })
  await tray.getByRole('button', { name: /^Roll/ }).click()
  await expect.poll(() => rolled.length).toBe(1)
  expect(rolled[0]?.roll.who).toBe('Petra')
  await tray.getByRole('button', { name: 'Close the dice' }).click()

  // Back before the second: it is refused, and the dice go.
  await page.getByRole('button', { name: /^Roll Agility/ }).click()
  out = false
  await tray.getByRole('button', { name: /^Roll/ }).click()
  await expect(row).toContainText('They aren’t out. Undo takes back')
  await expect(dice).toHaveCount(0)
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

test('a finished character in no campaign is offered the ways into one', async ({ page }) => {
  await buildBard(page)
  const sheet = new URL(page.url()).pathname.replace(/(\/c\/[^/]+\/).*/, '$1')
  await sitAtTable(page, null)
  await page.route('**/api/tables/', route =>
    route.fulfill({ json: { tables: [], away: [], awaySeats: [] } })
  )
  await page.route('**/api/campaigns/**', savedList('campaigns').answer)
  await page.goto(sheet)
  const ways = page.getByRole('region', { name: 'Find a campaign' })
  await expect(ways.getByRole('link', { name: 'Start a campaign' })).toBeVisible()
  await ways.getByRole('button', { name: 'Open an invite link' }).click()
  await ways.getByLabel('Invite link').fill('https://duality.town/campaigns/join/abcdef123456/')
  await ways.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(page).toHaveURL(/\/campaigns\/join\/abcdef123456\/$/)

  await page.goto(sheet)
  await ways.getByRole('button', { name: 'I play solo' }).click()
  await expect(ways).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('navigation', { name: 'Sheet pages' })).toBeVisible()
  await expect(ways).toHaveCount(0)
})
