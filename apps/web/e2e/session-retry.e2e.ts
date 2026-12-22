import { expect, type Page, test } from '@playwright/test'

/**
 * Who is signed in, when the first ask gets no answer: the page keeps asking,
 * and until it knows, it never says signed out. The Worker's answers are stood
 * in for, so no account is needed.
 */
const MIRA = { version: 1, id: 'mira0001', name: 'Mira', updatedAt: 2 }

/** The Builder's list with one character in this browser; `trouble` is how the ask fails until `heal`. */
async function open(page: Page, trouble: 'drop' | 'error') {
  let healthy = false
  const asks = { count: 0 }
  await page.route('**/auth/session/', route => {
    asks.count++
    if (healthy) return route.fulfill({ json: { account: 'acct-1', name: 'Sam', avatarUrl: null } })
    return trouble === 'drop' ? route.abort() : route.fulfill({ status: 500, body: 'oops' })
  })
  await page.route('**/api/characters/**', route =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { characters: [], deleted: [] } })
      : route.fulfill({ json: route.request().postDataJSON() })
  )
  await page.addInitScript(
    c => localStorage.setItem('duality.characters.v1', JSON.stringify([c])),
    MIRA
  )
  await page.goto('/build/')
  await expect(page.locator('.roster-list li')).toHaveCount(1)
  return {
    asks,
    heal: () => {
      healthy = true
    }
  }
}

for (const trouble of ['drop', 'error'] as const)
  test(`after one that fails (${trouble}), it asks again by itself and saves`, async ({ page }) => {
    const { asks, heal } = await open(page, trouble)
    await expect.poll(() => asks.count).toBeGreaterThan(1)
    // Still unknown: neither the header nor the list says signed out.
    const main = page.locator('.roster')
    await expect(main).toContainText('1 saved in this browser')
    await expect(main.getByRole('button', { name: 'Sign in' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCount(0)
    heal()
    await expect(main).toContainText('1 saved to your account')
    await expect(page.getByRole('button', { name: 'Sam' })).toBeVisible()
  })

for (const event of ['visibilitychange', 'online'])
  test(`${event} asks at once`, async ({ page }) => {
    const { asks, heal } = await open(page, 'error')
    // The waits are 1, 2, then 4 seconds: after the third ask, the next is 4 away.
    await expect.poll(() => asks.count, { intervals: [50] }).toBe(3)
    heal()
    await page.evaluate(name => {
      const target = name === 'online' ? window : document
      target.dispatchEvent(new Event(name))
    }, event)
    await expect(page.getByRole('button', { name: 'Sam' })).toBeVisible({ timeout: 2500 })
  })

test('while nobody can say who is signed in, the pages that need it say so', async ({ page }) => {
  const unknown = page.locator('main').getByText('can’t tell who is signed in right now')
  await page.route('**/auth/session/', route => route.fulfill({ status: 500, body: 'oops' }))
  await page.goto('/account/')
  await expect(unknown).toBeVisible()
  await page.goto('/campaigns/join/abc123/')
  await expect(unknown).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in to join' })).toHaveCount(0)
  for (const path of ['/campaigns/t/table1/', '/campaigns/t/table1/pc/acct-2/']) {
    await page.goto(path)
    await expect(unknown).toBeVisible()
  }
})

test('signed in, a check that fails later is made again until it is answered', async ({ page }) => {
  let status = 200
  await page.route('**/auth/session/', route =>
    status === 200
      ? route.fulfill({ json: { account: 'acct-1', name: 'Sam', avatarUrl: null } })
      : route.fulfill({ status, body: '' })
  )
  // Another account is signed in, says every list: the page asks who.
  await page.route('**/api/characters/**', route => route.fulfill({ status: 409, body: '{}' }))
  await page.goto('/build/')
  await expect(page.getByRole('button', { name: 'Sam' })).toBeVisible()
  status = 500
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await page.waitForTimeout(4500)
  status = 401
  await expect(page.getByRole('button', { name: 'Sam' })).toHaveCount(0)
})
