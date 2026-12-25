import { expect, type Page, test } from '@playwright/test'

/**
 * Sign out, from the header: work the account does not have is named first,
 * and once the session is over this browser holds no character or campaign.
 * The Worker's answers are stood in for, so no account is needed.
 */
const MIRA = { version: 1, id: 'mira0001', name: 'Mira', updatedAt: 2 }

async function signedIn(page: Page, saves: boolean) {
  let session = true
  await page.route('**/auth/session/', route =>
    session
      ? route.fulfill({ json: { account: 'acct-1', name: 'Sam', avatarUrl: null } })
      : route.fulfill({ status: 401, json: {} })
  )
  await page.route('**/auth/sign-out/', route => {
    session = false
    return route.fulfill({ status: 204 })
  })
  await page.route('**/api/campaigns/', route =>
    route.fulfill({ json: { campaigns: [], deleted: [] } })
  )
  await page.route('**/api/characters/**', route => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: { characters: [], deleted: [] } })
    return saves
      ? route.fulfill({ json: route.request().postDataJSON() })
      : route.fulfill({ status: 500, json: {} })
  })
  await page.goto('/')
  await page.evaluate(c => localStorage.setItem('duality.characters.v1', JSON.stringify([c])), MIRA)
}

const kept = (page: Page) =>
  page.evaluate(() => [
    JSON.parse(localStorage.getItem('duality.characters.v1') ?? '[]').length,
    localStorage.getItem('duality.characters.holding')
  ])

async function pressSignOut(page: Page) {
  await page.getByRole('button', { name: 'Sam' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
}

test('unsaved work is sent, then removed from the browser', async ({ page }) => {
  await signedIn(page, true)
  await pressSignOut(page)
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect.poll(() => kept(page)).toEqual([0, null])
})

test('the home page stops leading back to a character once they are signed out', async ({
  page
}) => {
  await signedIn(page, true)
  await page.evaluate(() =>
    localStorage.setItem(
      'duality.last.character',
      JSON.stringify({ id: 'mira0001', name: 'Mira', line: 'Level 1', href: '/build/c/mira0001/' })
    )
  )
  await page.reload()
  await expect(page.getByRole('link', { name: 'Mira Level 1 Open' })).toBeVisible()
  await pressSignOut(page)
  await expect(page.getByRole('link', { name: 'Mira Level 1 Open' })).toBeHidden()
  await expect(page.getByText('Daggerheart is a fantasy tabletop RPG.')).toBeVisible()
})

test('work that cannot be sent is named, and staying keeps it', async ({ page }) => {
  await signedIn(page, false)
  await pressSignOut(page)
  const dialog = page.getByRole('dialog', { name: 'Sign out without saving?' })
  await expect(page.getByText('Not saved to your account yet: Mira.')).toBeVisible()
  await page.getByRole('button', { name: 'Stay signed in' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: 'Sam' })).toBeVisible()
  expect((await kept(page))[0]).toBe(1)

  await pressSignOut(page)
  await page.getByRole('button', { name: 'Sign out anyway' }).click()
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible()
  await expect.poll(() => kept(page)).toEqual([0, null])
})

test('another account signing in after a lapse drops the copy, on any page', async ({ page }) => {
  await signedIn(page, true)
  await page.evaluate(() =>
    localStorage.setItem(
      'duality.characters.holding',
      JSON.stringify({ account: 'someone-else', at: { mira0001: 2 } })
    )
  )
  await page.reload()
  await expect.poll(() => kept(page)).toEqual([0, null])
})

test('deleting the account removes the browser’s copy with it', async ({ page }) => {
  await signedIn(page, true)
  let session = true
  await page.route('**/auth/session/', route =>
    session
      ? route.fulfill({ json: { account: 'acct-1', name: 'Sam', avatarUrl: null } })
      : route.fulfill({ status: 401, json: {} })
  )
  await page.route('**/auth/delete-account/', route => {
    session = false
    return route.fulfill({ status: 204 })
  })
  await page.goto('/account/')
  // A wiki page not saved yet, as the kit's editor keeps it.
  await page.evaluate(() =>
    sessionStorage.setItem(
      'st-draft:wiki',
      JSON.stringify({ name: 'Mossgate', at: Date.now(), value: {} })
    )
  )
  await page.getByLabel('Type DELETE to confirm').fill('DELETE')
  await page.getByRole('button', { name: 'Delete account' }).click()
  await expect(page.getByRole('status')).toContainText('are deleted.')
  await expect.poll(() => kept(page)).toEqual([0, null])
  expect(await page.evaluate(() => sessionStorage.getItem('st-draft:wiki'))).toBeNull()
})
