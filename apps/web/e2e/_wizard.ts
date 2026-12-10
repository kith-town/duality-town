import { expect, type Page } from '@playwright/test'

/** Walks the creation wizard as a player does (`src/builder/Builder.tsx`). */

export const wizard = (page: Page) => page.locator('.wz-main')
const pages = (page: Page) => page.locator('.wz-nav')

/** Opens a row of the step's list and presses Select in what opens. */
async function pick(page: Page, name: RegExp | string) {
  const row = typeof name === 'string' ? new RegExp(`^${name}`) : name
  await wizard(page).getByRole('button', { name: row }).first().click()
  await wizard(page)
    .getByRole('button', { name: /^Select/ })
    .first()
    .click()
}

/** Next, to the page named `step`, whose address ends in `slug`. */
export async function next(page: Page, step: string, slug = step.toLowerCase()) {
  await pages(page)
    .getByRole('link', { name: new RegExp(step) })
    .click()
  await expect(page).toHaveURL(new RegExp(`/build/${slug}/$`))
}

async function backToList(page: Page) {
  await wizard(page)
    .getByRole('button', { name: /^‹ Back/ })
    .click()
}

/** A finished level 1 Bard, made through every required page. */
export async function buildBard(page: Page) {
  await page.goto('/build/')
  await page.getByRole('button', { name: 'Start a character' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/new character/i)
  await expect(page.locator('.wz-progress')).toContainText('0/6')

  await wizard(page).getByRole('button', { name: /^Bard/ }).first().click()
  await wizard(page).getByRole('button', { name: 'Select Troubadour' }).click()
  await expect(page.locator('.wz-progress')).toContainText('1/6')
  await next(page, 'Ancestry')

  await pick(page, 'Elf')
  await next(page, 'Community')
  await pick(page, 'Highborne')
  await expect(page.locator('.wz-progress')).toContainText('2/6')
  await next(page, 'Transformation')
  await next(page, 'Traits')

  await wizard(page).getByRole('button', { name: 'Use suggested' }).first().click()
  await expect(page.locator('.wz-progress')).toContainText('3/6')
  await next(page, 'Primary')

  await pick(page, 'Rapier')
  await next(page, 'Secondary')
  await next(page, 'Armor', 'armor')
  await pick(page, 'Leather Armor')
  await backToList(page)
  await wizard(page)
    .getByRole('button', { name: /^Minor Health Potion/ })
    .click()
  await wizard(page)
    .getByRole('button', { name: /^A romance novel/ })
    .click()
  await expect(page.locator('.wz-progress')).toContainText('4/6')
  await next(page, 'Experiences')

  await wizard(page).getByRole('textbox', { name: 'First Experience' }).fill('Wandering Minstrel')
  await wizard(page).getByRole('textbox', { name: 'Second Experience' }).fill('Court Gossip')
  await expect(page.locator('.wz-progress')).toContainText('5/6')
  await next(page, 'Domain cards', 'cards')

  await pick(page, 'Enrapture')
  await backToList(page)
  await pick(page, 'Book of Ava')
  await expect(page.locator('.wz-progress')).toContainText('6/6')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/edit character/i)
}
