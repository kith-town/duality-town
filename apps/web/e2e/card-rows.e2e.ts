import { expect, test } from '@playwright/test'

/** Grids of cards are even rows: each as tall as its tallest card, in reading and tab order. */

test('domain cards stand in even rows, in reading and tab order', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one column on a phone')
  await page.goto('/domain-cards/?view=cards')
  const boxes = await page.locator('#arcana .card-grid').evaluate(el =>
    // The card itself, not only the cell it stands in.
    [...el.querySelectorAll('.dcard')].map(c => {
      const r = c.getBoundingClientRect()
      return { top: Math.round(r.top), left: Math.round(r.left), height: Math.round(r.height) }
    })
  )
  expect(boxes.length).toBeGreaterThan(3)
  boxes.slice(1).forEach((b, i) => {
    const a = boxes[i] ?? b
    expect(b.top > a.top || (b.top === a.top && b.left > a.left)).toBe(true)
    if (b.top === a.top) expect(Math.abs(b.height - a.height)).toBeLessThanOrEqual(1)
  })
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

test('a narrower window gives the cards fewer, whole columns', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one column on a phone')
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/domain-cards/?view=cards')
  const grid = page.locator('#arcana .card-grid')
  const widths = () =>
    grid.evaluate(el => [
      ...new Set([...el.children].map(c => Math.round(c.getBoundingClientRect().width)))
    ])
  await page.setViewportSize({ width: 760, height: 900 })
  await expect.poll(async () => (await widths()).length).toBe(1)
  expect((await widths())[0]).toBeGreaterThan(200)
})
