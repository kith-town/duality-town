import { expect, test } from '@playwright/test'

/** Homebrew gear: written in on the Builder's gear pages, worn on the sheet, deleted again. */

const bard = {
  id: 'e2e-own',
  version: 1,
  updatedAt: 1,
  name: 'Test Sheet',
  class: 'bard',
  subclass: 'wordsmith',
  ancestry: 'elf',
  community: 'loreborne',
  traits: { agility: 0, strength: -1, finesse: 1, instinct: 0, presence: 2, knowledge: 1 },
  primary: 'rapier',
  armor: 'leather-armor',
  experiences: ['Singer', 'Liar']
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    saved => {
      if (!localStorage.getItem('duality.characters.v1'))
        localStorage.setItem('duality.characters.v1', saved)
    },
    JSON.stringify([bard])
  )
})

test('a homebrew weapon is added and chosen, rolled from the sheet, and deleted', async ({
  page
}) => {
  await page.goto('/build/c/e2e-own/build/primary/')
  await page.addStyleTag({ content: 'astro-dev-toolbar { display: none }' })
  await page.getByRole('button', { name: 'Add a homebrew weapon' }).click()
  const form = page.getByRole('form', { name: 'New homebrew weapon' })
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled()
  await form.getByLabel('Name', { exact: true }).fill('Storm Saber')
  await form.getByLabel(/^Damage before/).fill('2d8')
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled()
  await form.getByLabel(/^Damage before/).fill('d8+2')
  await form.getByLabel(/^Trait/).selectOption('finesse')
  // Reading a weapon in the list keeps what is written so far.
  await page.getByRole('button', { name: 'Broadsword' }).first().click()
  await page.getByRole('button', { name: /^‹ Back/ }).click()
  await expect(form.getByLabel('Name', { exact: true })).toHaveValue('Storm Saber')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(/Homebrew, Tier 1/)).toBeVisible()

  await page.goto('/build/c/e2e-own/')
  await expect(page.getByRole('button', { name: 'Attack with Storm Saber' })).toBeVisible()
  await expect(
    page.locator('#pane-gear a[href*="own:"], .grp-weapons a[href*="own:"]')
  ).toHaveCount(0)

  await page.goto('/build/c/e2e-own/build/primary/')
  await page.getByRole('button', { name: 'Delete Storm Saber' }).click()
  await expect(page.getByRole('button', { name: 'Delete Storm Saber' })).toHaveCount(0)
  await page.addStyleTag({ content: 'astro-dev-toolbar { display: none }' })
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button', { name: 'Delete Storm Saber' })).toBeVisible()
})
