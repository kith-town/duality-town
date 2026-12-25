import type { Locator, Page } from '@playwright/test'

/**
 * Opens the sheet of a character saved in this browser. The sheet fills in
 * whatever `c` leaves out (`upgrade` in `src/builder/character.ts`), so a spec
 * names only what it is about.
 */
export async function openSheet(page: Page, c: Record<string, unknown>) {
  const id = 'e2e-sheet'
  await page.addInitScript(
    saved => {
      if (!localStorage.getItem('duality.characters.v1'))
        localStorage.setItem('duality.characters.v1', saved)
    },
    JSON.stringify([{ id, version: 1, updatedAt: 1, name: 'Test Sheet', ...c }])
  )
  // Under `astro dev` its toolbar covers the foot of a phone, where the dice tray is.
  await page.addInitScript(() =>
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = 'astro-dev-toolbar { display: none }'
      document.head.appendChild(style)
    })
  )
  await page.goto(`/build/c/${id}/`)
  await sheetTabs(page).waitFor()
}

/** The sheet's own tabs: they say it is there. The page that loads it has the same two halves. */
export const sheetTabs = (page: Page): Locator =>
  page.getByRole('navigation', { name: 'Sheet pages' })

/** One line of marks, by its name and what is marked: "Hit Points: 2 of 6". */
export const marks = (page: Page, name: string): Locator =>
  page.locator('.half-dark').getByRole('toolbar', { name: new RegExp(`^${name}: `) })

/** To another page of the sheet, by its tab. */
export const toTab = (page: Page, name: 'Play' | 'Features' | 'Gear' | 'Story' | 'Log' | 'Party') =>
  sheetTabs(page).getByRole('link', { name, exact: true }).click()

/** The window over the sheet, by its name (builder/Window.tsx). What it holds is the kit element's
    own, not its dialog's, so look for it from here. */
export const sheetWindow = (page: Page, name: string): Locator =>
  page.locator('st-dialog.win').filter({ has: page.getByRole('heading', { name, exact: true }) })

/** Takes back the last change: from its message, or while there is none from the button over Roll. */
export const undoLast = (page: Page): Promise<void> =>
  page
    .locator('.undo-toast:not(.empty), .fabs')
    .getByRole('button', { name: 'Undo' })
    .filter({ visible: true })
    .first()
    .click()
