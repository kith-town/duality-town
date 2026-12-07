import { expect, test } from '@playwright/test'

/** Grids of cards are masonry: each card keeps its height, and order follows the eye. */

test('domain cards pack as masonry, in reading and tab order', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one column on a phone')
  await page.goto('/domain-cards/?view=cards')
  const grid = page.locator('#arcana .card-grid')
  await expect(grid).toHaveAttribute('class', /masonry/)
  // Native grid lanes, or the script's row spans.
  await expect
    .poll(() =>
      grid.evaluate(
        (el) => getComputedStyle(el).display === 'grid-lanes' || el.hasAttribute('data-lanes'),
      ),
    )
    .toBe(true)
  const boxes = await grid.evaluate((el) =>
    [...el.children].map((c) => {
      const r = c.getBoundingClientRect()
      return { top: Math.round(r.top), left: Math.round(r.left), height: Math.round(r.height) }
    }),
  )
  // Source order (so tab order) is visual order: each card starts no higher than the one before.
  boxes.slice(1).forEach((b, i) => {
    const a = boxes[i] ?? b
    expect(b.top > a.top || (b.top === a.top && b.left > a.left)).toBe(true)
  })
  // Cards keep their own height instead of stretching to the tallest in a row.
  expect(new Set(boxes.map((b) => b.height)).size).toBeGreaterThan(1)
})
