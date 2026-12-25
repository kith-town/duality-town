import { expect, type Page, test } from '@playwright/test'
import { sitAtTable } from './_seat'

/** Between the pages: nothing written is lost, and a lost connection is never told as something else. */

const json = (status: number, body: unknown) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body)
})
const signedOut = (page: Page) =>
  page.route('**/auth/session/', r => r.fulfill(json(401, { errorMessage: 'Not signed in' })))

test('a note to the site is kept while its writer signs in', async ({ page }) => {
  await signedOut(page)
  await page.goto('/feedback/')
  await expect(page.getByText('You need to be signed in to send this.')).toBeVisible()
  await page.getByRole('radio', { name: 'Something broken' }).check()
  await page.getByLabel('Your note').fill('The dice tray closes when I scroll.')
  await page.goto('/about/')
  await page.goto('/feedback/')
  await expect(page.getByLabel('Your note')).toHaveValue('The dice tray closes when I scroll.')
  await expect(page.getByRole('radio', { name: 'Something broken' })).toBeChecked()
})

test('a visitor’s note goes on to sign in, and waits filled in for them to send', async ({
  page
}) => {
  await signedOut(page)
  await page.route('**/auth/sign-in/**', r => r.fulfill({ contentType: 'text/html', body: 'away' }))
  await page.goto('/feedback/')
  await page.getByLabel('Your note').fill('The dice tray closes when I scroll.')
  await page.getByRole('button', { name: 'Sign in and send' }).click()
  await expect(page).toHaveURL(/\/auth\/sign-in\/\?to=%2Ffeedback%2F$/)
  await page.unroute('**/auth/session/')
  await page.route('**/auth/session/', r =>
    r.fulfill(json(200, { account: 'a1', name: 'Ana', avatarUrl: null }))
  )
  await page.goto('/feedback/')
  await expect(page.getByText('Press Send to send your note.')).toBeVisible()
  await expect(page.getByLabel('Your note')).toHaveValue('The dice tray closes when I scroll.')
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible()
})

test('the home page leads back to the character open last, until they are gone', async ({
  page
}) => {
  await signedOut(page)
  await page.goto('/')
  await expect(page.getByText('Daggerheart is a fantasy tabletop RPG.')).toBeVisible()
  await expect(page.getByText('Your last character and campaign')).toBeHidden()
  await page.goto('/build/quick/')
  await page
    .getByRole('button', { name: /^Play / })
    .first()
    .click()
  const name = await page.getByRole('heading', { level: 1 }).innerText()
  await page.goto('/')
  await expect(page.getByText('Daggerheart is a fantasy tabletop RPG.')).toBeHidden()
  await page.getByRole('link', { name: new RegExp(`^${name} Level 1 .*Open$`) }).click()
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
  await page.evaluate(() => localStorage.removeItem('duality.last.character'))
  await page.goto('/build/')
  await page.getByRole('button', { name: `Delete ${name}` }).click()
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Delete character' }).click()
  await expect(page.getByRole('button', { name: `Delete ${name}` })).toHaveCount(0)
  await page.goto('/')
  await expect(page.getByText('Daggerheart is a fantasy tabletop RPG.')).toBeVisible()
})

test('an account that does not answer is not told as an empty one', async ({ page }) => {
  await page.route('**/auth/session/', r =>
    r.fulfill(json(200, { accountId: 'a1', name: 'Ana', avatar: null }))
  )
  await page.route('**/api/characters/**', r => r.fulfill(json(500, {})))
  await page.route('**/api/sheets/**', r => r.fulfill(json(404, {})))
  await page.goto('/build/')
  const said = page.getByText('Your account can’t be reached')
  await expect(said).toBeVisible()
  await page.goto('/build/c/nobody12/')
  await expect(said).toBeVisible()
  await expect(page.getByText('You can’t open this sheet')).toHaveCount(0)
})

test('an invite that cannot be reached offers another try, not a new link', async ({ page }) => {
  await signedOut(page)
  let up = false
  await page.route('**/api/tables/join/**', r =>
    up
      ? r.fulfill(json(200, { name: 'The Long Road', gmName: 'Sam', joined: false }))
      : r.fulfill(json(503, {}))
  )
  await page.goto('/campaigns/join/abcdefghijklmnop/')
  await expect(page.getByRole('alert')).toHaveText(
    'The invite could not be read. Check your connection.'
  )
  await expect(page.getByText('Ask your GM')).toHaveCount(0)
  up = true
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('heading', { name: 'Join The Long Road' })).toBeVisible()
})

test('an invite that is no longer good says to ask for a new one', async ({ page }) => {
  await signedOut(page)
  await page.route('**/api/tables/join/**', r =>
    r.fulfill(json(404, { errorMessage: 'That invite is not valid any more' }))
  )
  await page.goto('/campaigns/join/abcdefghijklmnop/')
  await expect(page.getByText('Ask your GM for a new link.')).toBeVisible()
})

test('a sheet that cannot load says so, and tries again when asked', async ({ page }) => {
  await signedOut(page)
  let up = false
  await page.route('**/api/sheets/**', r =>
    r.fulfill(up ? json(404, { errorMessage: 'No such sheet' }) : json(500, {}))
  )
  await page.goto('/build/c/nobody12/')
  await expect(page.getByText('This sheet could not be loaded. Trying again…')).toBeVisible()
  up = true
  await page.getByRole('button', { name: 'Try now' }).click()
  await expect(page.getByRole('heading', { name: 'You can’t open this sheet' })).toBeVisible()
})

test('the GM’s address for a campaign takes a player in it to their own page', async ({ page }) => {
  await sitAtTable(page, null)
  await page.goto('/campaigns/g/gms-own/')
  await expect(page).toHaveURL(/\/campaigns\/t\/e2e\/$/)
  await expect(page.getByRole('heading', { name: 'The Witherwild' })).toBeVisible()
  await page.goto('/campaigns/g/gms-own/pc/friend/story/')
  await expect(page).toHaveURL(/\/campaigns\/t\/e2e\/pc\/friend\/story\/$/)
  await page.goto('/campaigns/g/another/')
  await expect(page.getByRole('heading', { name: 'Campaign not found' })).toBeVisible()
})

test('a campaign is not called missing when the ones you play in cannot be read', async ({
  page
}) => {
  await sitAtTable(page, null)
  let up = false
  await page.route('**/api/tables/', r => (up ? r.fallback() : r.fulfill(json(503, {}))))
  await page.goto('/campaigns/g/gms-own/')
  await expect(page.getByRole('heading', { name: 'Campaigns can’t be reached' })).toBeVisible()
  up = true
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page).toHaveURL(/\/campaigns\/t\/e2e\/$/)
})
