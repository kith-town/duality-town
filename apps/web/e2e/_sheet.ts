import type { Page } from '@playwright/test'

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
  await page.goto(`/build/c/${id}/`)
  // Under `astro dev` its toolbar covers the foot of a phone, where the dice tray is.
  await page.addStyleTag({ content: 'astro-dev-toolbar { display: none }' })
}
