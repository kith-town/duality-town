import { expect, type Page, test } from '@playwright/test'
import { openSheet } from './_sheet'

/** The sheet on paper: every card in full, nothing over anything else, no page left blank. */

const wizard = {
  class: 'wizard',
  subclass: 'school-of-knowledge',
  ancestry: 'gnome',
  community: 'loreborne',
  primary: 'wand',
  armor: 'gambeson-armor',
  levels: [],
  cards: ['book-of-illiat', 'book-of-tyfar', 'book-of-ava'],
  play: {
    hp: 2,
    vault: ['book-of-ava'],
    notes: Array.from({ length: 30 }, (_, i) => `Note ${i + 1}`).join('\n')
  }
}

/** The pages in the PDF the browser makes of this page. */
async function pages(page: Page): Promise<number> {
  const pdf = (await page.pdf({ format: 'Letter' })).toString('latin1')
  return pdf.match(/\/Type\s*\/Page\b(?!s)/g)?.length ?? 0
}

/** The sheet as it goes to paper, held there to be looked at. */
async function onPaper(page: Page, blank = false) {
  await page.evaluate(b => {
    document.documentElement.classList.toggle('print-blank', b)
    window.dispatchEvent(new Event('beforeprint'))
  }, blank)
  await page.emulateMedia({ media: 'print' })
}

test('a sheet fills its pages: a level 1 character takes two', async ({ page, isMobile }) => {
  test.skip(isMobile, 'paper is the same from any screen')
  await openSheet(page, wizard)
  await expect(page.getByRole('heading', { name: 'Book of Illiat' })).toBeVisible()
  expect(await pages(page)).toBe(2)
})

test('loadout and vault print in full, and none covers another', async ({ page, isMobile }) => {
  test.skip(isMobile, 'paper is the same from any screen')
  await openSheet(page, wizard)
  await expect(page.getByRole('heading', { name: 'Book of Illiat' })).toBeVisible()
  await onPaper(page)
  await expect(page.locator('[data-deck] .blk')).toHaveCount(3)
  const boxes = await page
    .locator('.halves .blk, .halves .wp')
    .evaluateAll(all => all.map(x => x.getBoundingClientRect().toJSON() as DOMRect))
  boxes.forEach((a, i) => {
    for (const b of boxes.slice(i + 1)) {
      const over =
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
      expect(over).toBe(false)
    }
  })
  await expect(page.locator('.notes-print')).toContainText('Note 30')
  await expect(page.locator('.halves .notes')).toBeHidden()
})

test('the licence’s words print after the sheet, not over its last page', async ({
  page,
  isMobile
}) => {
  test.skip(isMobile, 'paper is the same from any screen')
  await openSheet(page, wizard)
  await onPaper(page)
  // A flex box or a grid is measured before it breaks across pages: only blocks grow with them.
  const boxes = await page.locator('.halves').evaluate(sheet => {
    const out: string[] = []
    for (let x: Element | null = sheet; x && x !== document.body; x = x.parentElement)
      out.push(getComputedStyle(x).display)
    return out
  })
  expect(boxes.filter(d => d !== 'block' && d !== 'contents')).toEqual([])
})

test('a note left open does not print over the sheet', async ({ page, isMobile }) => {
  test.skip(isMobile, 'paper is the same from any screen')
  await openSheet(page, wizard)
  await page.getByRole('button', { name: /^Evasion \d+$/ }).click()
  await expect(page.locator('.tell-note')).toBeVisible()
  await onPaper(page)
  await expect(page.locator('.tell-note')).toBeHidden()
})

test('the bar that follows a phone down the page stays off the paper', async ({
  page,
  isMobile
}) => {
  test.skip(!isMobile, 'a wide window has no bar')
  await openSheet(page, wizard)
  await page.locator('[data-deck="vault"]').scrollIntoViewIfNeeded()
  await expect(page.locator('.quickbar')).toBeVisible()
  await onPaper(page)
  await expect(page.locator('.quickbar')).toBeHidden()
})

test('a sheet for pencil has no marks and lines to write on', async ({ page, isMobile }) => {
  test.skip(isMobile, 'paper is the same from any screen')
  await openSheet(page, wizard)
  await expect(page.getByRole('heading', { name: 'Book of Illiat' })).toBeVisible()
  await onPaper(page, true)
  const filled = page.locator('.vital-hp .mark.on').first()
  await expect(filled).toHaveCSS('fill', 'rgb(255, 255, 255)')
  await expect(page.locator('.unanswered').first()).toBeVisible()
})
