import { expect, type Page, test } from '@playwright/test'
import { sitAtTable } from './_seat'
import { openCampaign } from './campaign'

/** What a GM and a player do on a campaign's page, on its two halves and on a phone. */

const COUNTDOWNS = ['The flood', 'The ledger', 'The regent', 'The siege'].map((name, i) => ({
  id: `k${i}`,
  name,
  kind: i === 0 ? 'consequence' : 'standard',
  start: 6,
  value: 6,
  loop: false,
  triggered: 0
}))
const ENCOUNTER = {
  id: 'e1',
  name: 'Ambush',
  partySize: 4,
  tier: 1,
  choices: { pace: 'standard', damageBoost: false },
  roster: [
    { slug: 'bear', count: 1 },
    { slug: 'giant-rat', count: 4 }
  ],
  environment: null,
  intensity: 'standard',
  notes: '',
  status: 'planned',
  table: []
}
const tab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Campaign' }).getByRole('link', { name })

test('a new campaign is named, opened to players and given an encounter, in that order', async ({
  page
}) => {
  await openCampaign(page)
  const steps = page.getByRole('list', { name: 'Set up the campaign' }).getByRole('listitem')
  await expect(steps).toHaveCount(3)
  const name = steps.nth(0).getByRole('textbox', { name: 'Campaign name' })
  await name.fill('The Long Ford')
  await name.press('Enter')
  await expect(steps.nth(0)).toContainText('Done:')
  await expect(page.getByRole('heading', { level: 1, name: 'The Long Ford' })).toBeVisible()
  // Enter goes on to the next step.
  await expect(steps.nth(1).getByRole('button')).toBeFocused()
  await steps.nth(2).getByRole('button', { name: 'Build the first encounter' }).click()
  await expect(page).toHaveURL(/\/e\/[^/]+\//)
  await page.goBack()
  await expect(steps.nth(2)).toContainText('Done:')
})

test('the pencil opens the name and the pitch, and Escape or a press elsewhere closes them', async ({
  page
}) => {
  await openCampaign(page, { name: 'The Witherwild' })
  const pencil = page.getByRole('button', { name: 'Edit name and pitch' })
  const pitch = page.getByRole('textbox', { name: 'Pitch' })
  await pencil.click()
  await expect(page.getByRole('textbox', { name: 'Campaign name' })).toBeFocused()
  await pitch.fill('A forest swallows the border towns.')
  await page.keyboard.press('Escape')
  await expect(pitch).toHaveCount(0)
  await expect(pencil).toBeFocused()
  await pencil.click()
  await expect(pitch).toHaveValue('A forest swallows the border towns.')
  await page.getByRole('heading', { name: 'Countdowns' }).click()
  await expect(pitch).toHaveCount(0)
  // Pressed into, then left with no press: a phone's keyboard closing.
  await pencil.click()
  await pitch.click()
  await pitch.blur()
  await expect(pitch).toHaveCount(0)
})

test('a name is typed whole, also as the last step, and one cleared away is kept as it was', async ({
  page
}) => {
  await openCampaign(page, {
    party: [{ id: 'm1', name: 'Ana', level: 2, characterId: null }],
    encounters: [ENCOUNTER]
  })
  const name = page.getByRole('textbox', { name: 'Campaign name' })
  await name.pressSequentially('The Long Ford')
  // A press on what is under the field counts, though the field goes as it is left.
  await page.getByRole('link', { name: /^Ambush/ }).click()
  await expect(page).toHaveURL(/\/e\/e1\//)
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'The Long Ford' })).toBeVisible()
  await page.getByRole('button', { name: 'Edit name and pitch' }).click()
  await name.fill('')
  await expect(name).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { level: 1, name: 'The Long Ford' })).toBeVisible()
})

test('a countdown goes down as the roll says, and a new size keeps what is left', async ({
  page
}) => {
  await openCampaign(page, { name: 'W', countdowns: COUNTDOWNS.slice(0, 1) })
  const flood = page.getByRole('button', { name: 'The flood', exact: true })
  await flood.click()
  await page.getByRole('button', { name: /^Failure with Hope/ }).click()
  await expect(page.getByTitle('4 left of 6')).toBeVisible()
  const resize = async (to: string) => {
    if (!(await page.getByRole('button', { name: 'Edit The flood' }).isVisible()))
      await flood.click()
    await page.getByRole('button', { name: 'Edit The flood' }).click()
    await page.getByLabel('Starts at').fill(to)
    await page.getByRole('button', { name: 'Save', exact: true }).click()
  }
  await resize('8')
  await expect(page.getByTitle('4 left of 8')).toBeVisible()
  await resize('3')
  await expect(page.getByTitle('3 left of 3')).toBeVisible()
})

test('a name in the fight goes to its stat block', async ({ page }) => {
  await openCampaign(page, { name: 'W', encounters: [ENCOUNTER] })
  await page.goto('/campaigns/g/abc12345/e/e1/')
  await page.getByRole('link', { name: 'Giant Rat', exact: true }).first().click()
  const block = page.getByRole('heading', { name: /^Giant Rat/ })
  await expect(block).toBeInViewport()
  // The page scrolls there smoothly: its first pixel is in view well before it arrives.
  await (await block.elementHandle())?.waitForElementState('stable')
  // Clear of what stays at the top of the window.
  const clear = await block.evaluate(el => {
    const { left, top, height } = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(left + 4, top + height / 2))
  })
  expect(clear).toBe(true)
})

test('on a phone the counters stay in view, and Overview has the first three countdowns', async ({
  page,
  isMobile
}) => {
  test.skip(!isMobile, 'the phone’s shape')
  await openCampaign(page, { name: 'W', fear: 4, countdowns: COUNTDOWNS })
  const countdowns = page.getByRole('region', { name: 'Countdowns' })
  await expect(countdowns.getByRole('listitem')).toHaveCount(3)
  await page.getByRole('button', { name: 'All 4 countdowns' }).click()
  await expect(countdowns.getByRole('listitem')).toHaveCount(4)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect(page.getByRole('button', { name: 'Gain a Fear' })).toBeInViewport()
  await expect(tab(page, 'Overview')).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Start session' })).toHaveCount(0)
})

test('a player reads Fear, has a Rules tab once there is a rule, and leaves from Party', async ({
  page
}) => {
  const table = await sitAtTable(page, null)
  await page.goto('/campaigns/t/e2e/')
  await expect(page.getByRole('region', { name: 'Fear' })).toContainText('3')
  await expect(page.getByRole('button', { name: 'Gain a Fear' })).toHaveCount(0)
  await expect(tab(page, 'Rules')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Leave campaign' })).toHaveCount(0)
  table.rules = { on: ['core.massive'], homebrew: [] }
  await page.reload()
  await tab(page, 'Rules').click()
  await expect(page).toHaveURL(/\/rules\/$/)
  // The address the tab had before.
  await page.goto('/campaigns/t/e2e/table/')
  await expect(tab(page, 'Rules')).toHaveAttribute('aria-current', 'page')
  await tab(page, 'Party').click()
  await page.getByRole('button', { name: 'Leave campaign' }).click()
  await expect(page.locator('st-confirm[open]')).toContainText('Your character stays yours.')
})

test('what the GM suggests comes before the character on a phone, and Overview says so from other tabs', async ({
  page,
  isMobile
}) => {
  const table = await sitAtTable(page, null)
  if (table.seats[0])
    table.seats[0].character = {
      id: 'mine',
      version: 1,
      updatedAt: 1,
      name: 'Pell',
      class: 'bard',
      ancestry: 'elf',
      community: 'loreborne'
    }
  table.suggestions = [{ id: 's1', to: 'me', at: 1, note: 'The lamp goes out.' }]
  await page.goto('/campaigns/t/e2e/')
  const said = page.getByText('The lamp goes out.')
  await expect(said).toBeVisible()
  const top = async (at: ReturnType<Page['locator']>) => (await at.boundingBox())?.y ?? 0
  // On the wide page it is beside the character.
  if (isMobile)
    expect(await top(said)).toBeLessThan(
      await top(page.getByRole('heading', { name: 'Your character' }))
    )
  await tab(page, 'Party').click()
  if (isMobile) await expect(tab(page, 'Overview')).toHaveAccessibleName(/suggest/i)
  else await expect(page.getByText('Your GM suggested something')).toBeVisible()
})
