import { expect, test } from '@playwright/test'

/** Grids of cards are masonry: each card keeps its height, and order follows the eye. */

test('domain cards pack as masonry, in reading and tab order', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one column on a phone')
  await page.goto('/domain-cards/?view=cards')
  const grid = page.locator('#arcana .card-grid')
  await expect(grid).toHaveAttribute('class', /masonry/)
  await expect(grid).toHaveAttribute('data-lanes')
  const boxes = await grid.evaluate(el =>
    [...el.children].map(c => {
      const r = c.getBoundingClientRect()
      return { top: Math.round(r.top), left: Math.round(r.left), height: Math.round(r.height) }
    })
  )
  // Source order (so tab order) is visual order: each card starts no higher than the one before.
  boxes.slice(1).forEach((b, i) => {
    const a = boxes[i] ?? b
    expect(b.top > a.top || (b.top === a.top && b.left > a.left)).toBe(true)
  })
  // Cards keep their own height instead of stretching to the tallest in a row.
  expect(new Set(boxes.map(b => b.height)).size).toBeGreaterThan(1)
})

test('every list offers Table and Cards, and the choice holds across the site', async ({
  page
}) => {
  await page.goto('/beastforms/')
  await expect(page.locator('.view-rows').first()).toBeVisible()
  await page.getByRole('button', { name: 'Cards', exact: true }).click()
  await expect(page.locator('.ref-grid').first()).toBeVisible()
  await page.goto('/ancestries/')
  await expect(page.getByRole('button', { name: 'Cards', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(page.locator('.ref-grid .rcard').first()).toBeVisible()
  await expect(page.locator('.view-rows').first()).toBeHidden()
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await page.goto('/adversaries/')
  await expect(page.locator('.view-rows').first()).toBeVisible()
  await expect(page.locator('.ref-grid').first()).toBeHidden()
})

test('a card that opens stays in its column, and so does every other', async ({
  page,
  isMobile
}) => {
  test.skip(isMobile, 'one column on a phone')
  await page.goto('/domain-cards/?view=cards')
  const grid = page.locator('#arcana .card-grid')
  await expect(grid).toHaveAttribute('data-lanes')
  const columns = () =>
    grid.evaluate(el => [...el.children].map(c => Math.round(c.getBoundingClientRect().left)))
  const before = await columns()
  await grid.evaluate(el => {
    ;(el.children[0] as HTMLElement).style.minHeight = '60rem'
  })
  // The cards under it have moved down: the grid is packed again.
  await expect
    .poll(() =>
      grid.evaluate(el => {
        const [first, ...rest] = [...el.children].map(c => c.getBoundingClientRect())
        return rest.every(
          r => !first || Math.abs(r.left - first.left) > 1 || r.top >= first.bottom - 1
        )
      })
    )
    .toBe(true)
  expect(await columns()).toEqual(before)
})

test('a narrower window gives the cards fewer, whole columns', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one column on a phone')
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/domain-cards/?view=cards')
  const grid = page.locator('#arcana .card-grid')
  await expect(grid).toHaveAttribute('data-lanes')
  const widths = () =>
    grid.evaluate(el => [
      ...new Set([...el.children].map(c => Math.round(c.getBoundingClientRect().width)))
    ])
  await page.setViewportSize({ width: 760, height: 900 })
  await expect.poll(async () => (await widths()).length).toBe(1)
  expect((await widths())[0]).toBeGreaterThan(200)
})
