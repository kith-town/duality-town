import { expect, test } from '@playwright/test'
import { raised } from '../src/table/levelUp'
import type { ClientMessage, TableInfo, TableSnapshot } from '../src/table/protocol'
import { savedList } from './_saved'
import { sitAtTable } from './_seat'
import { buildBard } from './_wizard'
import { savedCampaign } from './campaign'

/** "Level up the party": the GM's Party tab, and a player's sheet. */

test('the GM levels up the party and sees who is done', async ({ page }) => {
  const info: TableInfo = {
    id: 'e2e',
    name: 'The Witherwild',
    role: 'gm',
    gmName: 'Marlowe',
    campaignId: 'abc12345'
  }
  const pc = (id: string, name: string, levels: object[] = []) => ({ version: 1, id, name, levels })
  const table: TableSnapshot = {
    type: 'table',
    id: 'e2e',
    name: info.name,
    fear: 0,
    countdowns: [],
    rules: { on: [], homebrew: [] },
    gm: { accountId: 'me', name: 'Marlowe' },
    seats: [
      { accountId: 'ash', name: 'Ash', character: pc('c1', 'Marlo') },
      { accountId: 'rowan', name: 'Rowan', character: pc('c2', 'Wren') },
      { accountId: 'kit', name: 'Kit', character: null }
    ],
    suggestions: [],
    session: 0,
    you: { accountId: 'me', role: 'gm' }
  }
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
  let send = () => {}
  await page.routeWebSocket('**/api/tables/e2e/socket/', ws => {
    send = () => ws.send(JSON.stringify(table))
    send()
    ws.onMessage(said => {
      if (said === 'ping') return
      const m = JSON.parse(String(said)) as ClientMessage
      if (m.type !== 'level-up') return
      const up = m.off ? null : raised(table.seats.map(s => s.character))
      if (up) table.levelUp = up
      else delete table.levelUp
      send()
    })
  })

  await savedCampaign(page, { name: info.name })
  await page.goto('/campaigns/g/abc12345/party/')
  const press = page.getByRole('button', { name: 'Level up the party' })
  const list = page.getByRole('region', { name: 'Leveling up' })
  await press.click()
  await expect(list).toContainText('0/2 done')
  await expect(press).toHaveCount(0)

  table.seats[0] = { accountId: 'ash', name: 'Ash', character: pc('c1', 'Marlo', [{}]) }
  send()
  await expect(list).toContainText('1/2 done')
  await expect(list.getByRole('listitem').nth(1)).toContainText('Not yet level 2')

  await list.getByRole('button', { name: 'Cancel' }).click()
  await expect(list).toHaveCount(0)
  await expect(press).toBeVisible()
})

test('a player’s sheet offers the level the GM gave', async ({ page }) => {
  await buildBard(page)
  const sheet = new URL(page.url()).pathname.replace(/(\/c\/[^/]+\/).*/, '$1')
  const id = sheet.split('/').at(-2) ?? ''
  const table = await sitAtTable(page, null)
  table.levelUp = { [id]: 2 }
  await page.goto(sheet)
  await page.getByRole('button', { name: /^Play .* there$/ }).click()
  await expect(page.getByText('Your party leveled up.')).toBeVisible()
  await page.getByRole('link', { name: 'Go to level 2' }).click()
  await expect(page).toHaveURL(/\/level\//)
})
