import { expect, type Page, test } from '@playwright/test'

/** Starting a campaign asks Kith.town first (`src/campaigns/useStartCampaign.ts`), its answers played here. */

type Start = { linked: boolean; away: boolean; tables: { campaignId: string; name: string }[] }

const campaign = { version: 1, id: 'abc12345', name: '', createdAt: 1, updatedAt: 1 }

/** Signed in, with what Kith.town says as `start`; answers what was asked for. */
async function signedIn(page: Page, start: Start) {
  const sent: unknown[] = []
  await page.route('**/auth/session/', route =>
    route.fulfill({ json: { account: 'acct', name: 'Rae', avatarUrl: null } })
  )
  await page.route('**/api/tables/', route => route.fulfill({ json: { tables: [], away: [] } }))
  await page.route(/\/api\/(campaigns|characters)\/$/, route =>
    route.fulfill({ json: { campaigns: [], characters: [], deleted: [] } })
  )
  await page.route(/\/api\/campaigns\/abc12345\/$/, route =>
    route.fulfill({ json: route.request().postDataJSON() })
  )
  await page.route('**/api/campaigns/start/', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: start })
    const body = route.request().postDataJSON()
    sent.push(body)
    if (body.link) start.linked = true
    return route.fulfill({ json: body.link ? start : { campaign } })
  })
  return sent
}

const newCampaign = (page: Page) => page.getByRole('button', { name: 'New campaign' }).first()

test('signed out, a new campaign asks to sign in, and Cancel gives the button back', async ({
  page
}) => {
  await page.goto('/campaigns/')
  await expect(page.getByText('Running a campaign needs a free account.')).toBeVisible()
  const start = page.getByRole('button', { name: 'Sign in to start a campaign' })
  await start.click()
  const dialog = page.locator('st-link-dialog')
  await expect(dialog.getByText(/You need a Kith\.town account/)).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog.getByRole('dialog')).toBeHidden()
  await expect(start).toBeFocused()
  await expect(page.locator('.camp-card')).toHaveCount(0)
})

test('the first campaign links the account, then opens', async ({ page }) => {
  const sent = await signedIn(page, { linked: false, away: false, tables: [] })
  await page.goto('/campaigns/')
  await newCampaign(page).click()
  const dialog = page.locator('st-link-dialog')
  await expect(dialog.getByRole('heading', { name: 'Duality.town keeps' })).toBeVisible()
  await dialog.getByRole('button', { name: /^Link/ }).click()
  await expect(page).toHaveURL(/\/campaigns\/g\/abc12345\/$/)
  expect(sent).toEqual([{ link: true }, { id: expect.any(String) }])
})

test('linked, it opens at once', async ({ page }) => {
  const sent = await signedIn(page, { linked: true, away: false, tables: [] })
  await page.goto('/campaigns/')
  await newCampaign(page).click()
  await expect(page).toHaveURL(/\/campaigns\/g\/abc12345\/$/)
  expect(sent).toEqual([{ id: expect.any(String) }])
})

test('an answer it can’t read is said in plain words', async ({ page }) => {
  await signedIn(page, { linked: true, away: false, tables: [] })
  await page.route('**/api/campaigns/start/', route =>
    route.request().method() === 'GET' ? route.fallback() : route.fulfill({ json: {} })
  )
  await page.goto('/campaigns/')
  await newCampaign(page).click()
  await expect(page.getByText(/can’t be reached just now/)).toBeVisible()
  await expect(page.getByText(/undefined/)).toHaveCount(0)
})

test('linked, a campaign they run on Kith.town can be picked', async ({ page }) => {
  const tables = [{ campaignId: 'salt', name: 'The Salt Road' }]
  const sent = await signedIn(page, { linked: true, away: false, tables })
  await page.goto('/campaigns/')
  await newCampaign(page).click()
  const dialog = page.locator('st-link-dialog')
  await dialog.getByLabel('Its campaign on Kith.town').selectOption('salt')
  await dialog.getByRole('button').last().click()
  await expect(page).toHaveURL(/\/campaigns\/g\/abc12345\/$/)
  expect(sent).toEqual([{ kithCampaignId: 'salt' }])
})

test('with Kith.town away, it says to wait, and trying again goes on', async ({ page }) => {
  const start = { linked: true, away: true, tables: [] }
  await signedIn(page, start)
  await page.goto('/campaigns/')
  await newCampaign(page).click()
  const dialog = page.locator('st-link-dialog')
  start.away = false
  await dialog.getByRole('button', { name: 'Try again' }).click()
  await expect(page).toHaveURL(/\/campaigns\/g\/abc12345\/$/)
})

test('back from signing in, the press goes on', async ({ page }) => {
  const sent = await signedIn(page, { linked: false, away: false, tables: [] })
  await page.addInitScript(() => {
    if (location.pathname === '/campaigns/')
      sessionStorage.setItem(
        'duality.campaigns.starting',
        JSON.stringify({ press: 'new', at: Date.now() })
      )
  })
  await page.goto('/campaigns/?starting')
  await expect(page).toHaveURL(/\/campaigns\/g\/abc12345\/$/)
  expect(sent).toEqual([{ link: true }, { id: expect.any(String) }])
})

test('a press given up on the way to sign in makes nothing later', async ({ page }) => {
  const sent = await signedIn(page, { linked: false, away: false, tables: [] })
  await page.goto('/campaigns/')
  await page.evaluate(() =>
    sessionStorage.setItem(
      'duality.campaigns.starting',
      JSON.stringify({ press: 'new', at: Date.now() })
    )
  )
  await page.reload()
  await expect(newCampaign(page)).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('duality.campaigns.starting')))
    .toBeNull()
  expect(sent).toEqual([])
})
