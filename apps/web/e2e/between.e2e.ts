import { expect, type Page, test } from '@playwright/test'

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
  await expect(page.getByText('This sheet is not here')).toHaveCount(0)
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
  await expect(page.getByRole('heading', { name: 'This sheet is not here' })).toBeVisible()
})
