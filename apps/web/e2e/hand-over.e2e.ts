import { expect, test } from '@playwright/test'
import type { TableInfo, TableSnapshot } from '../src/table/protocol'
import { savedCampaign } from './campaign'

/** A GM hands their campaign to one of its players with the kit's `<st-hand-over>`. */
test('a GM hands the campaign to a player and plays in it', async ({ page }) => {
  let info: TableInfo = {
    id: 'e2e',
    name: 'The Witherwild',
    role: 'gm',
    gmName: 'Marlowe',
    campaignId: 'abc12345'
  }
  const table: TableSnapshot = {
    type: 'table',
    id: 'e2e',
    name: info.name,
    fear: 0,
    countdowns: [],
    rules: { on: [], homebrew: [] },
    gm: { accountId: 'me', name: 'Marlowe' },
    seats: [
      { accountId: 'ash', name: 'Ash', character: null },
      { accountId: 'rowan', name: 'Rowan', character: null }
    ],
    suggestions: [],
    session: 0,
    you: { accountId: 'me', role: 'gm' }
  }
  let body: object | undefined
  let up = false
  const asked: unknown[] = []
  await page.route('**/auth/session/', route =>
    route.fulfill({ json: { account: 'me', name: 'Marlowe', avatarUrl: null } })
  )
  await page.route('**/api/characters/', route =>
    route.fulfill({ json: { characters: [], deleted: [] } })
  )
  await page.route('**/api/campaigns/**', async route => {
    const gone = info.role !== 'gm'
    if (route.request().method() === 'PUT') {
      if (gone) return route.fulfill({ status: 410 })
      body = route.request().postDataJSON() as object
      return route.fulfill({ json: body })
    }
    return route.fulfill({
      json: { campaigns: gone || !body ? [] : [body], deleted: gone ? ['abc12345'] : [] }
    })
  })
  await page.route('**/api/tables/', route =>
    route.fulfill({ json: { tables: [info], away: [], awaySeats: [] } })
  )
  await page.route('**/api/tables/e2e/gm/', route => {
    asked.push(route.request().postDataJSON())
    if (!up) return route.fulfill({ status: 503, json: { errorMessage: 'Kith.town is away.' } })
    info = {
      id: 'e2e',
      name: info.name,
      role: 'player',
      gmName: 'Rowan',
      playing: 'abc12345'
    }
    return route.fulfill({ json: info })
  })
  await page.routeWebSocket('**/api/tables/e2e/socket/', ws => {
    const mine = info.role === 'gm'
    ws.send(
      JSON.stringify(
        mine
          ? table
          : {
              ...table,
              gm: { accountId: 'rowan', name: 'Rowan' },
              seats: [table.seats[0], { accountId: 'me', name: 'Marlowe', character: null }],
              you: { accountId: 'me', role: 'player' }
            }
      )
    )
  })

  await savedCampaign(page, { name: 'The Witherwild' })
  await page.goto('/campaigns/g/abc12345/')
  await page.getByRole('button', { name: 'Hand over campaign' }).click()
  const dialog = page.locator('st-hand-over')
  await expect(dialog.getByText('The Witherwild')).toBeVisible()
  await dialog.getByRole('combobox', { name: 'New GM' }).selectOption({ label: 'Rowan' })
  await dialog.getByRole('button', { name: 'Hand it over' }).click()
  // Refused: it says why, and the campaign is still theirs.
  await expect(dialog.getByRole('alert')).toHaveText('Kith.town is away.')
  up = true
  await dialog.getByRole('button', { name: 'Hand it over' }).click()
  await expect(page).toHaveURL(/\/campaigns\/t\/e2e\/$/)
  await expect(page.getByText('GM Rowan')).toBeVisible()
  expect(asked).toEqual([{ accountId: 'rowan' }, { accountId: 'rowan' }])
  // Their copy of it went with it.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('duality.campaigns.v1')))
    .not.toContain('abc12345')
})
