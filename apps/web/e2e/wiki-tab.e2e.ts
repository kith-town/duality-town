import { expect, type Page, test } from '@playwright/test'
import type { WikiAsk, WikiList, WikiPage } from 'kithtown/kith/core'
import { sitAtTable } from './_seat'
import { openCampaign } from './campaign'

/** The Wiki tab: the kit's `<st-wiki>`, on a player's campaign page and its GM's. */

const row = {
  slug: 'mossgate',
  title: 'Mossgate',
  kind: 'place',
  summary: 'A town of bridges',
  pictureUrl: null,
  player: null,
  hidden: false,
  oldTitles: []
}

/** Answers for the wiki as Kith.town would, and returns what was asked. */
async function wiki(page: Page, mayRun: boolean): Promise<WikiAsk[]> {
  const asks: WikiAsk[] = []
  await page.route('**/api/tables/e2e/kith/wiki/', async route => {
    const ask = route.request().postDataJSON() as WikiAsk
    asks.push(ask)
    const list: WikiList = { pages: [row], mayRun, namesakes: [] }
    const open: WikiPage = {
      ...row,
      id: 'p1',
      body: 'Nine bridges, one toll.',
      gmNotes: mayRun ? 'The toll keeper lies.' : null,
      version: 'v1',
      notesVersion: null,
      changedBy: null,
      changedAt: 1_790_000_000,
      sheetUrl: null,
      played: false,
      mayWrite: true,
      mayRun,
      mentions: []
    }
    const said = ask.act === 'page' ? open : ask.act === 'add' ? { slug: 'mossgate' } : list
    await route.fulfill({ json: { wiki: said } })
  })
  return asks
}

test('a player opens a page, whose address and Back work, and searches', async ({ page }) => {
  await sitAtTable(page, null)
  await wiki(page, false)
  await page.goto('/campaigns/t/e2e/')
  await page
    .getByRole('navigation', { name: 'Campaign' })
    .getByRole('link', { name: 'Wiki' })
    .click()
  const tab = page.getByRole('region', { name: 'Wiki', exact: true })
  await tab.getByRole('link', { name: 'Mossgate' }).click()
  await expect(page).toHaveURL(/\/campaigns\/t\/e2e\/wiki\/\?page=mossgate$/)
  await expect(tab.getByText('Nine bridges')).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/wiki\/$/)
  // The keyboard stays in the search box as the address follows it.
  await tab.getByRole('searchbox').pressSequentially('bridges', { delay: 60 })
  await expect(page).toHaveURL(/\/wiki\/\?q=bridges$/)
  await expect(tab.getByRole('searchbox')).toBeFocused()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  ).toBeLessThanOrEqual(0)
})

test('a GM begins a page from one of their NPCs', async ({ page }) => {
  await sitAtTable(page, null)
  await page.route('**/api/tables/', route =>
    route.fulfill({
      json: {
        tables: [
          {
            id: 'e2e',
            name: 'The Witherwild',
            role: 'gm',
            gmName: 'Ash',
            campaignId: 'abc12345',
            kithCampaignId: 'k1'
          }
        ],
        away: []
      }
    })
  )
  const asks = await wiki(page, true)
  await openCampaign(page, {
    name: 'The Witherwild',
    npcs: [
      { id: 'n1', name: 'Oda', description: 'Keeps the toll', motive: 'To retire', difficulty: 12 }
    ]
  })
  await page.goto('/campaigns/g/abc12345/prep/')
  await page.getByRole('button', { name: 'Add Oda to wiki' }).click()
  await expect(page).toHaveURL(/\/campaigns\/g\/abc12345\/wiki\/\?new=Oda$/)
  const tab = page.getByRole('region', { name: 'Wiki', exact: true })
  await expect(tab.getByText('Filled in from your NPC')).toBeVisible()
  await tab.getByRole('button', { name: 'Save' }).click()
  await expect
    .poll(() => asks.find(ask => ask.act === 'add'))
    .toMatchObject({
      words: {
        title: 'Oda',
        summary: 'Keeps the toll',
        gmNotes: 'Wants: To retire\n\nDifficulty: 12',
        hidden: true
      }
    })
})
