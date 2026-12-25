import { type Browser, expect, type TestInfo, test } from '@playwright/test'
import { type ScanOptions, scanPages } from 'jrvs-works-ci/playwright/axe'

/**
 * WCAG 2.2 AA (axe-core, the family's shared scan in
 * `jrvs-works-ci/playwright/axe`) on each top section's front page, a reference entry, every
 * page of a character sheet, the pages that make one, and every page of a campaign, at a desktop
 * and as a Pixel 7. The scan sets its own devices, so it runs once, on the desktop project.
 */
const PAGES = ['/', '/classes/bard/', '/build/', '/campaigns/', '/how-to-use/join-a-campaign/']

async function scan(
  browser: Browser,
  testInfo: TestInfo,
  {
    heading = '',
    ...options
  }: Pick<ScanOptions, 'pages' | 'storageState'> & {
    heading?: string | RegExp
  }
) {
  test.skip(testInfo.project.name !== 'desktop', 'the scan emulates both devices itself')
  test.setTimeout(120_000)
  const { results, violations } = await scanPages({
    ...options,
    browser,
    baseURL: testInfo.project.use.baseURL ?? '',
    // The Builder and Campaigns are drawn in the browser: no heading is there until they are.
    settled: (page, { timeout }) =>
      page.locator('h1', { hasText: heading }).first().waitFor({ timeout })
  })
  await testInfo.attach('a11y-report.json', {
    body: JSON.stringify(results, null, 2),
    contentType: 'application/json'
  })
  expect(violations, 'the attached a11y-report.json has the details').toEqual([])
}

test('the top sections have no accessibility violations', ({ browser }, testInfo) =>
  scan(browser, testInfo, { pages: PAGES }))

/** A finished character, with a two-handed weapon: the second hand's page has weapons that cannot be taken. */
const SHEET = {
  id: 'e2e-sheet',
  version: 1,
  updatedAt: 1,
  name: 'Aglet',
  class: 'wizard',
  subclass: 'school-of-war',
  ancestry: 'simiah',
  community: 'wanderborne',
  traits: { agility: 0, strength: -1, finesse: 1, instinct: 1, presence: 0, knowledge: 2 },
  experiences: ['Look With Your Hands', 'Odd Job'],
  primary: 'greatstaff',
  armor: 'leather-armor',
  potion: 'health',
  classItem: 0,
  cards: ['book-of-ava', 'bolt-beacon'],
  play: { hp: 2, stress: 1, vault: ['bolt-beacon'], conditions: ['Hidden'] }
}
/** A campaign with something on each of its pages. */
const CAMPAIGN = {
  id: 'e2e-camp',
  version: 1,
  createdAt: 1,
  updatedAt: 1,
  name: 'The Long Ford',
  pitch: 'A river town with one bridge.',
  partyLevel: 2,
  fear: 4,
  party: [
    { id: 'p1', name: 'Petra', level: 2, characterId: null },
    { id: 'p2', name: SHEET.name, level: 1, characterId: SHEET.id }
  ],
  countdowns: [
    { id: 'k1', name: 'The bridge burns', start: 6, value: 4, kind: 'standard' },
    { id: 'k2', name: 'The marsh finds them', start: 8, value: 0, kind: 'consequence' }
  ],
  npcs: [{ id: 'n1', name: 'Old Marn', description: 'Keeps the ferry' }],
  notes: 'Remember the bell.',
  encounters: [
    {
      id: 'e1',
      name: 'Ambush',
      partySize: 2,
      tier: 1,
      choices: { pace: 'standard', damageBoost: false },
      roster: [
        { slug: 'cave-ogre', count: 1 },
        { slug: 'giant-rat', count: 4 }
      ],
      environment: 'abandoned-grove',
      intensity: 'standard',
      notes: 'They wait above the ford.',
      status: 'planned',
      table: []
    }
  ],
  homebrew: { adversaries: [], environments: [] },
  rules: {
    on: ['core.massive'],
    homebrew: [
      {
        id: 'r1',
        name: 'Lamp oil',
        text: 'A lit lamp burns **one oil** each scene.',
        scars: false,
        trackers: [{ id: 't1', name: 'Oil', kind: 'counter', max: 6 }]
      }
    ]
  }
}
const saved = (origin: string, theme: string): ScanOptions['storageState'] => ({
  cookies: [],
  origins: [
    {
      origin,
      localStorage: [
        { name: 'duality.characters.v1', value: JSON.stringify([SHEET]) },
        { name: 'duality.campaigns.v1', value: JSON.stringify([CAMPAIGN]) },
        { name: 'theme', value: theme }
      ]
    }
  ]
})

for (const theme of ['light', 'dark']) {
  test(`every page of a character sheet has no accessibility violations, ${theme}`, ({
    browser,
    baseURL
  }, testInfo) =>
    scan(browser, testInfo, {
      heading: SHEET.name,
      pages: ['', 'features/', 'gear/', 'story/', 'log/'].map(at => `/build/c/${SHEET.id}/${at}`),
      storageState: saved(new URL(baseURL ?? '').origin, theme)
    }))

  test(`editing, levelling and printing a character has no accessibility violations, ${theme}`, ({
    browser,
    baseURL
  }, testInfo) =>
    scan(browser, testInfo, {
      // On a phone the wizard is headed by the character's own name.
      heading: /^(Edit character|Aglet|Level up|Print-and-play cards)$/,
      pages: [
        ...['class', 'traits', 'secondary', 'cards', 'story'].map(step => `build/${step}/`),
        'level/',
        'cards/'
      ].map(at => `/build/c/${SHEET.id}/${at}`),
      storageState: saved(new URL(baseURL ?? '').origin, theme)
    }))

  test(`every page of a campaign has no accessibility violations, ${theme}`, ({
    browser,
    baseURL
  }, testInfo) =>
    scan(browser, testInfo, {
      heading: /^(The Long Ford|Rules|Ambush)$/,
      pages: [
        ...['', 'party/', 'prep/', 'wiki/', 'safety/', 'notes/', 'kith/', 'rules/'],
        ...['', 'fight/', 'add/'].map(at => `e/e1/${at}`)
      ].map(at => `/campaigns/g/${CAMPAIGN.id}/${at}`),
      storageState: saved(new URL(baseURL ?? '').origin, theme)
    }))
}
