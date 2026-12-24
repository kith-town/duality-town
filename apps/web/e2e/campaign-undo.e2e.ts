import { expect, type Page, test } from '@playwright/test'

/** What a GM deletes or marks can be taken back, and the encounter pages say what their numbers mean. */

async function open(page: Page, path: string) {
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
        party: [
          { id: 'm1', name: 'Ana', level: 5 },
          { id: 'm2', name: 'Bo', level: 5 }
        ],
        npcs: [
          { id: 'n1', name: 'Old Marrow', notes: 'Innkeeper' },
          { id: 'n2', name: 'Pim', notes: '' }
        ],
        sessions: [{ id: 's1', number: 1, title: 'Start', date: '2026-12-01', recap: 'We met.' }],
        encounters: [
          {
            id: 'e1',
            name: 'Ambush',
            partySize: 4,
            tier: 1,
            choices: { pace: 'standard', damageBoost: false },
            roster: [
              { slug: 'cave-ogre', count: 1 },
              { slug: 'jagged-knife-bandit', count: 4 }
            ],
            environment: null,
            intensity: 'standard',
            notes: '',
            status: 'planned',
            table: []
          }
        ]
      }
    ])
  )
  await page.goto(path)
  await page.addStyleTag({ content: 'astro-dev-toolbar { display: none }' })
}

const undo = (page: Page) =>
  page.locator('.undo-toast').getByRole('button', { name: 'Undo' }).click()

test('a deleted encounter comes back from the campaign page', async ({ page }) => {
  await open(page, '/campaigns/g/c1/e/e1/scene/')
  await page.getByRole('button', { name: 'Delete encounter' }).click()
  await expect(page).toHaveURL(/\/campaigns\/g\/c1\/$/)
  await expect(page.locator('.undo-toast')).toContainText('Deleted Ambush')
  await expect(page.getByRole('link', { name: /Ambush/ })).toHaveCount(0)
  await undo(page)
  await expect(page.getByRole('link', { name: /Ambush/ }).first()).toBeVisible()
})

test('an encounter takes the size and tier of the party as it is now', async ({ page }) => {
  await open(page, '/campaigns/g/c1/e/e1/')
  const stale = page.locator('.enc-stale')
  await expect(stale).toContainText('Your party is now 2 PCs at Tier 3.')
  await stale.getByRole('button', { name: 'Use these' }).click()
  await expect(stale).toHaveCount(0)
  // Over budget with a Solo in it: the bonus that went is still in the list, struck through.
  await expect(page.locator('.enc-warn')).toContainText('over budget')
  await expect(page.locator('.adj-row.gone')).toContainText('No longer applies')
})

test('the address of a fight, from before, opens its encounter', async ({ page }) => {
  await open(page, '/campaigns/g/c1/e/e1/run/')
  await expect(page.locator('.enc .tally')).toHaveCount(2)
  await expect(page.getByRole('button', { name: /^(Run|Resume)/ })).toHaveCount(0)
})
