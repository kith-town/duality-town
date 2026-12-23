import type { Page } from '@playwright/test'

/**
 * A campaign saved in this browser, as one made before linking to Kith.town was
 * asked for: starting one takes an account (`kith-start.e2e.ts`). Lands on the list.
 */
export async function savedCampaign(page: Page, more: object = {}): Promise<void> {
  await page.goto('/campaigns/')
  await page.evaluate(more => {
    const at = Date.now()
    localStorage.setItem(
      'duality.campaigns.v1',
      JSON.stringify([
        {
          version: 1,
          id: 'abc12345',
          name: '',
          partyLevel: 1,
          createdAt: at,
          updatedAt: at,
          ...more
        }
      ])
    )
  }, more)
  await page.reload()
}

/** The same, opened. */
export async function openCampaign(page: Page, more: object = {}): Promise<void> {
  await savedCampaign(page, more)
  await page.goto('/campaigns/g/abc12345/')
}
