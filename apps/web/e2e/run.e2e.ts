import { expect, type Page, test } from '@playwright/test'

/** The GM's run screen: a fight keeps its marks, its dice roll, and nothing hides what the GM needs. */

async function openRun(page: Page, encounter: Record<string, unknown> = {}) {
  await page.addInitScript(
    saved => {
      if (!localStorage.getItem('duality.campaigns.v1'))
        localStorage.setItem('duality.campaigns.v1', saved)
    },
    JSON.stringify([
      {
        version: 1,
        id: 'c1',
        name: 'Test campaign',
        encounters: [
          {
            id: 'e1',
            name: 'Ambush',
            partySize: 4,
            tier: 1,
            choices: { pace: 'standard', damageBoost: false },
            roster: [
              { slug: 'swarm-of-rats', count: 1 },
              { slug: 'jagged-knife-bandit', count: 2 }
            ],
            environment: 'abandoned-grove',
            intensity: 'standard',
            notes: '',
            status: 'planned',
            table: [],
            ...encounter
          }
        ]
      }
    ])
  )
  await page.goto('/campaigns/g/c1/e/e1/run/')
  await page.addStyleTag({ content: 'astro-dev-toolbar { display: none }' })
}

const rats = "Swarm of Rats's Hit Points"

test('a Horde at half its Hit Points deals its lower damage', async ({ page }) => {
  await openRun(page)
  const card = page.locator('.run-card').filter({ hasText: 'Swarm of Rats' })
  await expect(card).toContainText('1d8+2')
  await card.getByRole('button', { name: `${rats} 3`, exact: true }).click()
  await expect(card).toContainText('1d4+1')
  await card.getByRole('button', { name: "Roll Swarm of Rats's damage" }).click()
  await expect(card.locator('.run-rolled')).toContainText('damage')
})

test('ending a fight keeps its marks, and Start over can be undone', async ({ page, isMobile }) => {
  // On a phone the fight's own buttons stand in the Scene tab, out of the adversaries' room.
  const press = async (name: string) => {
    if (isMobile) await page.getByRole('tab', { name: 'Scene' }).click()
    await page.getByRole('button', { name, exact: true }).click()
    if (isMobile) await page.getByRole('tab', { name: 'Adversaries' }).click()
  }
  await openRun(page)
  const hp = page.getByRole('group', { name: new RegExp(`^${rats}`) })
  await hp.getByRole('button').nth(1).click()
  await press('End')
  await expect(hp).toHaveAccessibleName(/: 2 of 6/)
  await press('Start over')
  await expect(hp).toHaveAccessibleName(/: 0 of 6/)
  await page.locator('.undo-toast').getByRole('button', { name: 'Undo' }).click()
  await expect(hp).toHaveAccessibleName(/: 2 of 6/)
  await press('Reopen')
  if (isMobile) await page.getByRole('tab', { name: 'Scene' }).click()
  await expect(page.getByRole('button', { name: 'End', exact: true })).toBeVisible()
  if (isMobile) await page.getByRole('tab', { name: 'Adversaries' }).click()
  await expect(hp).toHaveAccessibleName(/: 2 of 6/)
})

test('an adversary who joins leaves the marks alone', async ({ page }) => {
  await openRun(page)
  const hp = page.getByRole('group', { name: new RegExp(`^${rats}`) })
  await hp.getByRole('button').first().click()
  await page.getByLabel('An adversary to add to the fight').selectOption('jagged-knife-bandit')
  await page.getByRole('button', { name: 'Add', exact: true }).first().click()
  await expect(page.locator('.run-card')).toHaveCount(4)
  await expect(hp).toHaveAccessibleName(/: 1 of 6/)
})

test('an open card has its tracks above its features', async ({ page }) => {
  await openRun(page)
  const card = page.locator('.run-card').filter({ hasText: 'Swarm of Rats' })
  await card.getByRole('button', { name: 'Features' }).click()
  const tracks = await card.locator('.run-tracks').boundingBox()
  const features = await card.locator('.features').boundingBox()
  expect(tracks && features && tracks.y + tracks.height <= features.y).toBe(true)
  // And all of it stays inside the card, however long a feature's name is.
  expect(await card.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
})
