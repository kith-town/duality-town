import type { Page } from '@playwright/test'
import type { SessionAnswer } from '../src/lib/auth/paths'
import type { ClientMessage, TableSnapshot } from '../src/table/protocol'

/** Signs the page in and answers for one live table, as the Worker and its room would. Returns what the room holds. */
export async function sitAtTable(page: Page, character: unknown): Promise<TableSnapshot> {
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
      json: {
        tables: [
          { id: 'e2e', name: table.name, role: 'player', gmName: 'Marlowe', playing: 'gms-own' }
        ]
      }
    })
  )
  await page.routeWebSocket('**/api/tables/e2e/socket/', ws => {
    ws.send(JSON.stringify(table))
    // The room answers an assigned character or a settled suggestion by sending the table back.
    ws.onMessage(said => {
      if (said === 'ping') return
      const m = JSON.parse(String(said)) as ClientMessage
      const [mine, ...rest] = table.seats
      if (m.type === 'character' && mine)
        table.seats = [{ ...mine, character: m.character }, ...rest]
      else if (m.type === 'resolve')
        table.suggestions = table.suggestions.filter(s => s.id !== m.id)
      else return
      ws.send(JSON.stringify(table))
    })
  })
  return table
}
