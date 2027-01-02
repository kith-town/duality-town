import { expect, type Page, test } from '@playwright/test'
import type { TableRoll } from '../src/table/protocol'
import { savedList } from './_saved'
import { sitAtTable } from './_seat'
import { marks, toTab } from './_sheet'
import { savedCampaign } from './campaign'

/** What a campaign keeps for whoever was away: its rolls, their GM's edits, and word of its sessions. */

const roll = (n: number, fear = 0): TableRoll => ({
  ...{ id: `r${n}`, at: Date.UTC(2026, 11, 1 + n, 20), who: 'Mira', player: 'Rowan' },
  ...{ label: `Agility ${n}`, result: fear ? '9 with Fear' : '14 with Hope' },
  ...{ detail: 'Hope 3 · Fear 6', tone: fear ? 'fear' : 'hope', fear }
})

/** At a campaign as its player, listed as `more` says. */
async function sitAt(page: Page, more: object = {}) {
  const table = await sitAtTable(page, null)
  const listed = { id: 'e2e', name: table.name, role: 'player', gmName: 'Marlowe', ...more }
  await page.route('**/api/tables/', route =>
    route.fulfill({ json: { tables: [listed], away: [], awaySeats: [] } })
  )
  await page.route(/\/api\/tables\/e2e\/kith\/(\?again)?$/, route =>
    route.fulfill({ json: { table: null, why: 'setup' } })
  )
  return { table, listed }
}

/** At it as its GM, with the campaign saved in this browser. */
async function runIt(page: Page, more: object = {}) {
  const at = await sitAt(page, { role: 'gm', campaignId: 'abc12345', ...more })
  at.table.you = { accountId: 'gm', role: 'gm' }
  await page.route('**/api/campaigns/**', savedList('campaigns').answer)
  await savedCampaign(page, { name: at.table.name, fear: at.table.fear })
  return at
}

test('a GM reads the rolls of an old session, and adds the Fear of a new one', async ({ page }) => {
  const { table } = await runIt(page)
  table.rolls = [roll(3, 1), roll(2)]
  table.moreRolls = true
  const asked: (string | null)[] = []
  await page.route('**/api/tables/e2e/rolls/**', route => {
    asked.push(new URL(route.request().url()).searchParams.get('before'))
    return route.fulfill({ json: { rolls: [roll(1)], more: false } })
  })
  await page.goto('/campaigns/g/abc12345/')
  const rolls = page.getByRole('region', { name: 'Rolls', exact: true })
  await expect(rolls.getByRole('listitem')).toHaveCount(2)
  await expect(rolls).toContainText('Rowan, ')
  await expect(rolls.getByRole('button', { name: 'Add 1 Fear from Mira’s roll' })).toBeVisible()
  await rolls.getByRole('button', { name: 'Show older rolls' }).click()
  await expect(rolls.getByRole('listitem')).toHaveCount(3)
  await expect(rolls.getByRole('button', { name: 'Show older rolls' })).toHaveCount(0)
  expect(asked).toEqual(['r2'])
})

test('a GM links an older campaign to Kith.town, from any tab that needs it', async ({ page }) => {
  const { listed } = await runIt(page)
  await page.route('**/api/tables/e2e/kith/safety/', route =>
    route.fulfill({ json: { safety: null } })
  )
  let met = false
  await page.route('**/api/tables/e2e/kith/link/', route => {
    if (!met) return route.fulfill({ json: { campaignId: null, why: 'setup', signIn: true } })
    Object.assign(listed, { kithCampaignId: 'the-wild' })
    return route.fulfill({ json: { campaignId: 'the-wild', table: null, why: 'away' } })
  })
  await page.goto('/campaigns/g/abc12345/safety/')
  const press = page.getByRole('button', { name: 'Link to Kith.town' })
  const dialog = page.locator('st-link-dialog')
  await press.click()
  await dialog.getByRole('button', { name: 'Link it' }).click()
  // Kith.town has never seen them: it is linked once they sign in there.
  await expect(page.getByRole('link', { name: 'Sign in to Kith.town' })).toBeVisible()

  // Back with no account there, they can press again. The line for players is not for them.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(press).toBeVisible()
  await expect(page.getByText('Ask your GM to link it')).toHaveCount(0)

  met = true
  await page.goto('/campaigns/g/abc12345/kith/')
  await expect(page.getByText('This campaign isn’t on Kith.town yet.')).toBeVisible()
  await press.click()
  await dialog.getByRole('button', { name: 'Link it' }).click()
  await expect(press).toHaveCount(0)
})

test('a player is asked once how they hear about sessions', async ({ page }) => {
  await sitAt(page, { kithCampaignId: 'the-wild' })
  let hearing = { by: null as string | null, address: null, discord: true, answered: false }
  const sent: unknown[] = []
  await page.route('**/api/tables/e2e/kith/hearing/', route => {
    const body = route.request().postDataJSON()
    if (body) {
      sent.push(body)
      hearing = { ...hearing, by: body.by, answered: true }
    }
    return route.fulfill({ json: { hearing } })
  })
  await page.goto('/campaigns/t/e2e/')
  const asks = page.getByRole('region', { name: 'How do you want to hear about sessions?' })
  await asks.getByRole('button', { name: 'DM me on Discord' }).click()
  await expect(asks).toContainText('The bot DMs you')
  expect(sent).toEqual([{ by: 'discord', timezone: expect.any(String) }])
  await page.reload()
  await expect(page.getByRole('region', { name: 'Your character' })).toBeVisible()
  await expect(asks).toHaveCount(0)
})

test('a player is told what their GM changed while they were away, and can undo it', async ({
  page
}) => {
  const { table } = await sitAt(page)
  const c = { id: 'mine', version: 1, name: 'Mira', class: 'bard', updatedAt: 5, levels: [] }
  const play = { hp: 0, stress: 0, hope: 2 }
  const mine = { ...c, play: { ...play, hp: 2 }, campaign: null }
  const characters = savedList('characters')
  characters.items.set('mine', mine)
  // One time for every read: a later one is an edit they have not seen.
  const editedAt = Date.now() - 60_000
  await page.route('**/api/characters/**', route =>
    new URL(route.request().url()).pathname === '/api/characters/'
      ? characters.answer(route)
      : route.fulfill({
          json: {
            edits: [
              {
                ...{ _id: 'one:play', field: 'play', before: play, after: mine.play },
                ...{ ts: editedAt, kind: 'manual', source: 'gm-edit', state: 'applied' }
              }
            ]
          }
        })
  )
  if (table.seats[0]) table.seats[0].character = mine
  await page.goto('/build/c/mine/')
  const line = page.locator('st-gm-edits')
  await expect(line).toContainText('your GM changed Hit Points.')
  await line.getByRole('button', { name: 'See the log' }).click()
  await expect(page).toHaveURL(/\/log\/$/)
  await page.getByRole('button', { name: 'Undo: Marked 2 Hit Points' }).click()
  await expect(page.getByRole('button', { name: /^Undo: Marked/ })).toHaveCount(0)
  await expect(page.locator('.sheet-log')).toContainText('Marked 2 Hit Points')
  await toTab(page, 'Play')
  await expect(marks(page, 'Hit Points')).toHaveAccessibleName(/: 0 of/)
  // Seen: it is not said again.
  const readAgain = page.waitForResponse(/\/api\/characters\/mine\//)
  await page.reload()
  await (await readAgain).finished()
  await expect(marks(page, 'Hit Points')).toBeVisible()
  await expect(line.getByRole('status')).toHaveCount(0)
})
