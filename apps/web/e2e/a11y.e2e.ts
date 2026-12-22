import { expect, test } from '@playwright/test'
import { scanPages } from 'jrvs-works-ci/playwright/axe'

/**
 * WCAG 2.2 AA (axe-core, the family's shared scan in
 * `jrvs-works-ci/playwright/axe`) on each top section's front page and a reference entry, at a
 * desktop and as a Pixel 7. The scan sets its own devices, so it runs once,
 * on the desktop project.
 */
const PAGES = ['/', '/classes/bard/', '/build/', '/campaigns/', '/how-to-use/join-a-campaign/']

test('the top sections have no accessibility violations', async ({
  browser,
  baseURL
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the scan emulates both devices itself')
  test.setTimeout(120_000)
  const { results, violations } = await scanPages({
    browser,
    baseURL: baseURL ?? '',
    pages: PAGES,
    // The Builder and Campaigns are drawn in the browser: no heading is there until they are.
    settled: (page, { timeout }) => page.locator('h1').first().waitFor({ timeout })
  })
  await testInfo.attach('a11y-report.json', {
    body: JSON.stringify(results, null, 2),
    contentType: 'application/json'
  })
  expect(violations, 'the attached a11y-report.json has the details').toEqual([])
})
