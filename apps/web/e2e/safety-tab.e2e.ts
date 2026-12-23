import { expect, test } from '@playwright/test'
import type { CampaignSafety, SafetyChange } from 'kithtown/kith/ui/safety'
import { sitAtTable } from './_seat'
import { openCampaign } from './campaign'

/** The Safety tab: the kit's `<st-safety>`, on a player's campaign page and its GM's. */

test('a player reads the lines and veils and adds one', async ({ page }) => {
  await sitAtTable(page, null)
  let kept: CampaignSafety = {
    campaignId: 'c1',
    runs: false,
    lines: [{ id: 'l1', kind: 'veil', body: 'Surgery' }],
    conduct: { campaign: 'Be **kind**.', gms: [] }
  }
  const sent: SafetyChange[] = []
  await page.route('**/api/tables/e2e/kith/safety/', async route => {
    if (route.request().method() === 'POST') {
      const change = route.request().postDataJSON() as SafetyChange
      sent.push(change)
      if (change.act === 'add')
        kept = {
          ...kept,
          lines: [...kept.lines, { id: 'l2', kind: change.kind, body: change.body }]
        }
    }
    await route.fulfill({ json: { safety: kept } })
  })
  await page.goto('/campaigns/t/e2e/')
  const tabs = page.getByRole('navigation', { name: 'Campaign' })
  await tabs.getByRole('link', { name: 'Safety' }).click()
  await expect(page).toHaveURL(/\/campaigns\/t\/e2e\/safety\/$/)
  const safety = page.getByRole('region', { name: 'Safety' })
  await expect(safety.getByRole('heading', { name: 'X Card' })).toBeVisible()
  await expect(safety.getByText('Surgery')).toBeVisible()
  await safety.getByRole('button', { name: 'Add a line or a veil' }).click()
  await safety.getByRole('textbox').first().fill('Spiders')
  await safety.getByRole('button', { name: 'Add it' }).click()
  await expect(safety.getByText('Spiders')).toBeVisible()
  expect(sent).toEqual([{ act: 'add', kind: 'line', body: 'Spiders' }])
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  ).toBeLessThanOrEqual(0)
})

test('a GM with no players yet is told when the tools come', async ({ page }) => {
  await openCampaign(page)
  await page
    .getByRole('navigation', { name: 'Campaign' })
    .getByRole('link', { name: 'Safety' })
    .click()
  await expect(page.getByText('once you invite players')).toBeVisible()
})

test('a GM whose campaigns can’t be read is told so, and can try again', async ({ page }) => {
  await sitAtTable(page, null)
  let up = false
  await page.route('**/api/tables/', route =>
    route.fulfill(up ? { json: { tables: [], away: [], awaySeats: [] } } : { status: 503 })
  )
  await openCampaign(page)
  await page
    .getByRole('navigation', { name: 'Campaign' })
    .getByRole('link', { name: 'Safety' })
    .click()
  await expect(page.getByText('safety tools can’t be reached')).toBeVisible()
  up = true
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('once you invite players')).toBeVisible()
})

test('a GM whose sign-in can’t be checked is not left waiting', async ({ page }) => {
  await page.route('**/auth/session/', route => route.fulfill({ status: 503 }))
  await openCampaign(page)
  await page.evaluate(() => localStorage.setItem('duality.campaigns.holding', 'me'))
  await page.goto('/campaigns/g/abc12345/safety/')
  await expect(page.getByText('can’t tell who is signed in')).toBeVisible()
})
