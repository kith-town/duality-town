import { expect, type Page, test } from '@playwright/test'
import type { TableInfo } from '../src/table/protocol'
import { savedList } from './_saved'
import { sitAtTable } from './_seat'
import { savedCampaign } from './campaign'

/** A campaign's Kith.town tab: what is on it, and how it keeps up. */

/** The campaign as Kith.town has it, with nothing scheduled. */
const onKith = () => ({
  campaignId: 'the-wild',
  name: 'The Witherwild',
  url: 'https://kith.town/table/campaign/the-wild',
  member: true,
  runs: false,
  gm: false,
  next: null as unknown,
  calledOff: [],
  upcoming: [],
  channel: null,
  recent: []
})
const KITH_READ = /\/api\/tables\/e2e\/kith\/(\?again)?$/

async function sitAtLinkedTable(page: Page) {
  await sitAtTable(page, null)
  await page.route('**/api/tables/', route =>
    route.fulfill({
      json: {
        tables: [
          { id: 'e2e', name: 'W', role: 'player', gmName: 'Marlowe', kithCampaignId: 'the-wild' }
        ]
      }
    })
  )
}
const campaignTab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Campaign' }).getByRole('link', { name })

test('a session added on Kith.town shows on a page already open', async ({ page }) => {
  await sitAtLinkedTable(page)
  const now = Math.floor(Date.now() / 1000)
  const table = onKith()
  let away = false
  let reads = 0
  await page.route(KITH_READ, route => {
    reads++
    return route.fulfill({ json: away ? { table: null, why: 'away' } : { table } })
  })
  /** The reader leaves the tab and comes back. */
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.goto('/campaigns/t/e2e/')
  const tab = campaignTab(page, 'Kith.town')
  const card = page.locator('st-campaign-card')
  await expect(card).toHaveCount(0)
  await tab.click()
  await expect(page).toHaveURL(/\/campaigns\/t\/e2e\/kith\/$/)
  await expect(card).toContainText('Nothing scheduled yet')
  await expect(tab).toHaveAccessibleName('Kith.town')

  table.next = {
    sessionId: 's0',
    title: 'The Witherwild — Session 0',
    campaignName: 'The Witherwild',
    startsAt: now - 60,
    endsAt: now + 7200,
    state: 'SCHEDULED',
    canAnswer: true,
    myIntent: null,
    tally: { in: 3, maybe: 0, out: 0, noReply: 2 }
  }
  // Until it is answered the tab says so, whichever one is open.
  await comeBack()
  await expect(tab).toHaveAccessibleName(/wants your answer/)

  table.next = {
    ...(table.next as object),
    canAnswer: false,
    myIntent: 'in',
    tally: { in: 4, maybe: 0, out: 0, noReply: 1 }
  }
  await comeBack()
  await expect(tab).toHaveAccessibleName('Kith.town')
  await expect(card).toContainText('On now')
  await expect(card).toContainText('Session 0 · 4 in')

  // Kith.town away for a moment takes nothing off the page.
  away = true
  const before = reads
  await comeBack()
  await expect.poll(() => reads).toBeGreaterThan(before)
  await expect(card).toContainText('On now')
})

test('a campaign its GM renames shows its new name on the Kith.town tab', async ({ page }) => {
  const info: TableInfo = {
    id: 'e2e',
    name: 'The Witherwild',
    role: 'gm',
    gmName: 'Marlowe',
    campaignId: 'abc12345',
    kithCampaignId: 'the-wild'
  }
  const table = { ...onKith(), runs: true, gm: true }
  const campaigns = savedList('campaigns')
  await page.route('**/auth/session/', route =>
    route.fulfill({ json: { account: 'me', name: 'Marlowe', avatarUrl: null } })
  )
  await page.route('**/api/characters/', route =>
    route.fulfill({ json: { characters: [], deleted: [] } })
  )
  await page.route('**/api/campaigns/**', route => campaigns.answer(route))
  await page.route('**/api/tables/', route =>
    route.fulfill({ json: { tables: [info], away: [], awaySeats: [] } })
  )
  await page.routeWebSocket('**/api/tables/e2e/socket/', () => undefined)
  await page.route(KITH_READ, route => route.fulfill({ json: { table } }))
  await page.route('**/api/tables/e2e/name/', route => {
    const { name } = route.request().postDataJSON()
    info.name = name
    table.name = name
    return route.fulfill({ json: info })
  })
  await savedCampaign(page, { name: info.name })
  await page.goto('/campaigns/g/abc12345/kith/')
  const card = page.locator('st-campaign-card')
  await expect(card).toContainText('The Witherwild')
  await page.getByRole('button', { name: /^Edit name/ }).click()
  const field = page.getByRole('textbox', { name: /name/i }).first()
  await field.fill('The Sablewood')
  await field.press('Enter')
  await expect(card).toContainText('The Sablewood')
})

test('a Kith.town tab that could not be read is read again on coming back to it', async ({
  page
}) => {
  await sitAtLinkedTable(page)
  let up = false
  await page.route(KITH_READ, route =>
    up ? route.fulfill({ json: { table: onKith() } }) : route.fulfill({ status: 502, json: {} })
  )
  await page.goto('/campaigns/t/e2e/kith/')
  await expect(page.getByRole('alert')).toContainText('The campaign here still works.')
  up = true
  await campaignTab(page, 'Overview').click()
  await campaignTab(page, 'Kith.town').click()
  await expect(page.locator('st-campaign-card')).toContainText('Nothing scheduled yet')
})

test('the Kith.town tab fills the page, light or dark with the site', async ({ page }) => {
  await sitAtLinkedTable(page)
  await page.route(KITH_READ, route => route.fulfill({ json: { table: onKith() } }))
  await page.goto('/campaigns/t/e2e/kith/')
  const card = page.locator('st-campaign-card')
  await expect(card).toContainText('Nothing scheduled yet')
  await expect(card.getByRole('button', { name: /Kith\.town/ })).toHaveCount(0)
  /** How light the section's words are, 0 to 1: it stands on the page's own ground, so they turn with it. */
  const words = (theme: 'light' | 'dark') =>
    card.evaluate((element, wear) => {
      document.documentElement.dataset.theme = wear
      const section = element.shadowRoot?.querySelector('section') as HTMLElement
      const [red = 0] = (getComputedStyle(section).color.match(/[\d.]+/g) ?? []).map(Number)
      return red / 255
    }, theme)
  expect(await words('light')).toBeLessThan(0.3)
  expect(await words('dark')).toBeGreaterThan(0.8)
  const [tab, section] = await Promise.all([
    page.locator('section.kith').boundingBox(),
    card.boundingBox()
  ])
  expect(section?.width).toBeCloseTo(tab?.width ?? 0, 0)
})

test('an answer that did not save says why over the card, however long the recap', async ({
  page
}) => {
  await sitAtLinkedTable(page)
  const now = Math.floor(Date.now() / 1000)
  await page.route(KITH_READ, route =>
    route.fulfill({
      json: {
        table: {
          ...onKith(),
          next: {
            sessionId: 's0',
            startsAt: now + 7200,
            canAnswer: true,
            myIntent: null,
            tally: { in: 0, maybe: 0, out: 0, noReply: 1 }
          },
          recent: [{ number: 1, recaps: [{ body: 'The road went on.\n'.repeat(60) }] }]
        }
      }
    })
  )
  await page.route('**/api/tables/e2e/kith/answer/', route =>
    route.fulfill({ status: 502, json: { errorMessage: 'Kith.town did not take that' } })
  )
  await page.goto('/campaigns/t/e2e/kith/')
  // Scrolled until the button is at the top of the window, the card's own top is off it.
  const maybe = page.locator('st-campaign-card').getByRole('button', { name: 'Maybe' })
  await maybe.evaluate(button => {
    button.scrollIntoView({ block: 'start' })
    window.scrollBy(0, -80)
  })
  await maybe.click()
  await expect(page.getByRole('alert')).toContainText('did not take that')
  await expect(page.getByRole('alert')).toBeInViewport()
})

test('an answer changed while the first is still being saved is the one that stands', async ({
  page
}) => {
  await sitAtLinkedTable(page)
  const table = onKith()
  const next = {
    sessionId: 's0',
    startsAt: Math.floor(Date.now() / 1000) + 7200,
    canAnswer: true,
    myIntent: null as string | null,
    tally: { in: 0, maybe: 0, out: 0, noReply: 1 }
  }
  table.next = next
  const sent: string[] = []
  await page.route(KITH_READ, route => route.fulfill({ json: { table } }))
  await page.route('**/api/tables/e2e/kith/answer/', async route => {
    const { intent } = route.request().postDataJSON()
    sent.push(intent)
    await new Promise(done => setTimeout(done, 1000))
    next.myIntent = intent
    return route.fulfill({ json: { table } })
  })
  await page.goto('/campaigns/t/e2e/kith/')
  const card = page.locator('st-campaign-card')
  const pick = (name: string) => card.getByRole('button', { name, pressed: true })
  await card.getByRole('button', { name: 'In', exact: true }).click()
  await expect(pick('In')).toBeVisible({ timeout: 500 })
  await card.getByRole('button', { name: 'Maybe' }).click()
  await expect(pick('Maybe')).toBeVisible({ timeout: 500 })
  await expect.poll(() => next.myIntent).toBe('maybe')
  await expect(pick('Maybe')).toBeVisible()
  expect(sent).toEqual(['in', 'maybe'])
})

const bard = (id: string, name: string) => ({
  id,
  version: 1,
  name,
  class: 'bard',
  updatedAt: 1,
  levels: [],
  play: { hp: 0, stress: 0, hope: 2 }
})

test('a player brings the character they had in the campaign before', async ({ page }) => {
  await sitAtLinkedTable(page)
  const characters = savedList('characters')
  const link = { id: 'old', table: 'old', name: 'The Ember Court', rules: { on: [], homebrew: [] } }
  characters.items.set('wren', { ...bard('wren', 'Wren'), campaign: link })
  characters.items.set('bo', bard('bo', 'Bo'))
  await page.route('**/api/characters/**', route => characters.answer(route))
  await page.route(KITH_READ, route => route.fulfill({ json: { table: onKith(), follows: 'old' } }))
  await page.goto('/campaigns/t/e2e/')
  await expect(page.getByRole('button', { name: /^Bring/ })).toHaveCount(1)
  await page.getByRole('button', { name: 'Bring Wren from The Ember Court' }).click()
  await expect(page.getByRole('region', { name: 'Your character' })).toContainText('Wren')
  await expect(page.getByRole('button', { name: /^Bring/ })).toHaveCount(0)
})

test('the header counts what waits on them, on one row', async ({ page }) => {
  await sitAtLinkedTable(page)
  await page.route('**/api/tables/waiting/', route =>
    route.fulfill({
      json: {
        account: 'me',
        items: [
          {
            id: 'a',
            title: 'Are you coming to Session 4?',
            campaign: 'The Witherwild',
            at: 1,
            url: 'https://kith.town/inbox#a'
          }
        ],
        edits: [{ id: 'wren', name: 'Wren', at: Date.now(), href: '/build/c/wren/' }]
      }
    })
  )
  await page.goto('/license/')
  const count = page.getByRole('button', { name: '2 waiting on you' })
  const account = page.locator('header .account').first()
  await expect(count).toBeVisible()
  await expect(account).toBeVisible()
  const [a, b] = [await count.boundingBox(), await account.boundingBox()]
  expect(Math.abs((a?.y ?? 0) - (b?.y ?? 99))).toBeLessThan(12)
  await count.click()
  await expect(page.getByRole('link', { name: /Wren/ })).toHaveAttribute('href', '/build/c/wren/')
  await expect(page.getByRole('link', { name: /Session 4/ })).toBeVisible()
})
