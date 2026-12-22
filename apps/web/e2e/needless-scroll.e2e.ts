import { expect, type Page, test } from '@playwright/test'
import { kitSettled, needlessScroll } from 'kithtown/gates/playwright'
import type { SessionAnswer } from '../src/lib/auth/paths'
import type { TableSnapshot } from '../src/table/protocol'
import { emptyRoom } from './_emptyRoom'
import { buildBard } from './_wizard'

/**
 * No needless scrolling (Jrvs): a page scrolls only when its content demands it
 * (`emptyRoom`), and the footer ends a short page at the foot of the screen, in
 * the flow (the kit's `needlessScroll`). One address of every route type, and
 * every view of the Builder and Campaigns, on a desktop and a phone. A new
 * route joins the list here.
 */
const PAGES = [
  '/',
  '/classes/',
  '/classes/bard/',
  '/domain-cards/',
  '/adversaries/',
  '/rules/',
  '/rules/introduction/',
  '/about/',
  '/account/',
  '/api/',
  '/bot/',
  '/bot/privacy/',
  '/bot/terms/',
  '/build/',
  '/campaigns/',
  '/changelog/',
  '/downloads/',
  '/feedback/',
  '/license/',
  '/offline/',
  '/privacy/',
  '/reset-password/',
  '/sign-in/',
  '/sign-up/',
  '/whats-new/',
  // The 404 page, with nothing near enough to suggest.
  '/no-such-page-anywhere/'
]

/**
 * To another view of the app the page is in, as an in-app link goes there: no load.
 */
const visit = (page: Page, path: string) =>
  page.evaluate(to => {
    history.pushState(null, '', to)
    dispatchEvent(new PopStateEvent('popstate'))
  }, path)

/**
 * The page as it stands holds the rule; `what` names it in a failure. A view that
 * `fills` the window by design (the kit's `st-live`, whose regions scroll inside
 * it) may have room in it: only its footer is checked.
 */
async function holds(page: Page, what: string, { fills = false } = {}) {
  await kitSettled(page)
  // The kit's reading of main is `emptyRoom`'s here (`_emptyRoom.ts` says why).
  const footer = (await needlessScroll(page)).filter(f => !f.includes('taller than its content'))
  expect.soft([...footer, ...(fills ? [] : await emptyRoom(page))], what).toEqual([])
}

for (const path of PAGES) {
  test(`${path} scrolls only when its content demands it`, async ({ page }) => {
    await page.goto(path)
    await holds(page, path)
  })
}

test('the Builder scrolls only when its content demands it', async ({ page }) => {
  test.setTimeout(120_000)
  await buildBard(page)
  const base = new URL(page.url()).pathname.replace(/build\/[^/]+\/$/, '')
  await visit(page, '/build/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Character builder')
  await holds(page, 'the roster with a character')
  await visit(page, '/build/quick/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quick start')
  await holds(page, 'quick start')

  for (const step of [
    'class',
    'ancestry',
    'community',
    'transformation',
    'traits',
    'primary',
    'secondary',
    'armor',
    'experiences',
    'cards',
    'story'
  ]) {
    await visit(page, `${base}build/${step}/`)
    await expect(page.locator('.wz-main')).toBeVisible()
    await holds(page, `the wizard's ${step} step`)
  }
  for (const view of ['', 'story/', 'log/']) {
    await visit(page, `${base}${view}`)
    await expect(page.locator('st-sheet.sheet')).toBeVisible()
    await holds(page, `the sheet: ${view || 'its first page'}`)
  }
  await visit(page, `${base}cards/`)
  await holds(page, 'the cards to print')
})

test('levelling up scrolls only when its content demands it', async ({ page }) => {
  await buildBard(page)
  await visit(page, new URL(page.url()).pathname.replace(/build\/[^/]+\/$/, 'level/'))
  const foot = page.locator('.lvl-foot')
  await page.getByRole('textbox', { name: 'New Experience' }).fill('Tavern Legend')
  await holds(page, 'Achievements')

  await foot.getByRole('button', { name: /Advancements/ }).click()
  await page.getByRole('button', { name: 'Take' }).first().click()
  await page.locator('.pick-detail button').nth(0).click()
  await page.locator('.pick-detail button').nth(1).click()
  await page.getByRole('button', { name: 'Take' }).nth(2).click()
  await holds(page, 'Advancements')

  await foot.getByRole('button', { name: /Domain card/ }).click()
  await page.getByRole('button', { name: 'Choose as level card' }).first().click()
  await holds(page, 'Domain card')

  await foot.getByRole('button', { name: /Review/ }).click()
  await expect(page.locator('.lvl-review')).toBeVisible()
  await holds(page, 'Review')
})

test('a campaign scrolls only when its content demands it', async ({ page }) => {
  await page.goto('/campaigns/')
  await page.getByRole('button', { name: 'Start a campaign' }).first().click()
  await expect(page).toHaveURL(/\/campaigns\/g\/[^/]+\/$/)
  const base = new URL(page.url()).pathname
  await holds(page, 'Overview')
  for (const view of ['party', 'table', 'notes', 'rules']) {
    await visit(page, `${base}${view}/`)
    await expect(page.locator('.camp')).toBeVisible()
    await holds(page, view)
  }

  await visit(page, `${base}table/`)
  await page.getByRole('button', { name: 'New adversary' }).click()
  await expect(page).toHaveURL(/\/h\/[^/]+\/$/)
  await holds(page, 'a homebrew adversary')

  await visit(page, base)
  await page.getByRole('button', { name: 'Build the first encounter' }).click()
  await expect(page).toHaveURL(/\/e\/[^/]+\/$/)
  await holds(page, 'an encounter')
  await page.getByRole('button', { name: 'Run encounter' }).click()
  await expect(page).toHaveURL(/\/run\/$/)
  await holds(page, 'a running encounter', { fills: true })

  await visit(page, '/campaigns/')
  await expect(page.getByRole('button', { name: 'New campaign' })).toBeVisible()
  await holds(page, 'the list with a campaign')
})

/** Signs the page in and answers for one live table, as the Worker and its room would. */
async function sitAtTable(page: Page, character: unknown) {
  const account: SessionAnswer = { account: 'me', name: 'Ash', avatarUrl: null }
  const table: TableSnapshot = {
    type: 'table',
    id: 'e2e',
    name: 'The Witherwild',
    fear: 3,
    countdowns: [],
    rules: { on: [], homebrew: [] },
    gm: { accountId: 'gm', name: 'Marlowe', online: true },
    seats: [
      { accountId: 'me', name: 'Ash', character: null, online: true },
      { accountId: 'friend', name: 'Rowan', character, online: true }
    ],
    suggestions: [],
    session: 0,
    you: { accountId: 'me', role: 'player' }
  }
  await page.route('**/auth/session/', route => route.fulfill({ json: account }))
  await page.route('**/api/{characters,campaigns}/', route => route.fulfill({ status: 503 }))
  await page.route('**/api/tables/', route =>
    route.fulfill({
      json: { tables: [{ id: 'e2e', name: table.name, role: 'player', gmName: 'Marlowe' }] }
    })
  )
  await page.routeWebSocket('**/api/tables/e2e/socket/', ws => ws.send(JSON.stringify(table)))
}

test('a live table scrolls only when its content demands it', async ({ page }) => {
  await buildBard(page)
  const character = await page.evaluate(
    () => JSON.parse(localStorage.getItem('duality.characters.v1') ?? '[]')[0]
  )
  await sitAtTable(page, character)

  await page.goto('/campaigns/')
  await visit(page, '/campaigns/t/e2e/')
  await expect(page.getByRole('heading', { name: 'The Witherwild' })).toBeVisible()
  await holds(page, 'the table')

  for (const view of ['', 'story/', 'log/']) {
    await visit(page, `/campaigns/t/e2e/pc/friend/${view}`)
    await expect(page.locator('st-sheet.sheet')).toBeVisible()
    await holds(page, `a party member's sheet: ${view || 'its first page'}`)
  }

  await page.goto('/account/')
  await expect(page.getByText('Signed in as')).toBeVisible()
  await holds(page, '/account/, signed in')
})
