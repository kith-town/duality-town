import { expect, type Page, test } from '@playwright/test'
import { kitSettled } from 'kithtown/gates/playwright'
import { toTab } from './_sheet'
import { buildBard } from './_wizard'

/**
 * No word is split across two lines ("Revol/ver", Jrvs), and the page never scrolls
 * sideways to keep it whole: a wide table scrolls in its own box.
 */
const PAGES = [
  '/rules/western-campaigns/',
  '/rules/tech-based-campaigns/',
  '/rules/monster-hunting-campaigns/',
  '/rules/everyday-hero-starting-equipment/',
  '/classes/bard/',
  '/domains/sage/',
  '/weapons/',
  '/beastforms/great-predator/',
  '/beastforms/striking-serpent/',
  '/adversaries/sawtoothed-gillbeast/'
]

/** The words on the page that stand on more than one line. An address or code may break. */
const splitWords = (page: Page) =>
  page.evaluate(() => {
    const split: string[] = []
    const range = document.createRange()
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement
      if (!parent || parent.closest('script, style, code') || !parent.checkVisibility()) continue
      for (const word of (node.textContent ?? '').matchAll(
        /(?<![\w@/.])[\p{L}’']{3,}(?![@/.]\w)/gu
      )) {
        range.setStart(node, word.index)
        range.setEnd(node, word.index + word[0].length)
        const lines = [...range.getClientRects()].filter(box => box.width > 1)
        if (lines.some(box => Math.abs(box.top - (lines[0]?.top ?? 0)) > 4)) split.push(word[0])
      }
    }
    return split
  })

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

async function whole(page: Page, what: string) {
  await kitSettled(page)
  await page.evaluate(() => document.fonts.ready)
  expect.soft(await splitWords(page), `${what}: words split across lines`).toEqual([])
  expect.soft(await sideways(page), `${what}: scrolls sideways`).toBeLessThanOrEqual(0)
}

test('no word is split across two lines on a reference page', async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path)
    await whole(page, path)
  }
})

/** The words of a list that end past their own column. */
const pastTheirColumn = (page: Page) =>
  page.evaluate(() => {
    const past: string[] = []
    const range = document.createRange()
    for (const cell of document.querySelectorAll('.view-rows :is(td, th)')) {
      if (!cell.checkVisibility()) continue
      const edge = cell.getBoundingClientRect().right
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue
        range.selectNodeContents(node)
        const ends = [...range.getClientRects()].map(box => box.right)
        if (Math.max(0, ...ends) > edge + 1) past.push(node.textContent)
      }
    }
    return past
  })

test('no column of a list prints over the next, however wide the window', async ({
  page,
  isMobile
}) => {
  test.skip(isMobile, 'a window is resized')
  for (const list of ['weapons', 'armor', 'domain-cards', 'adversaries']) {
    await page.goto(`/${list}/`)
    await kitSettled(page)
    await page.evaluate(() => document.fonts.ready)
    for (const width of [700, 768, 961, 1024, 1180, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      expect.soft(await pastTheirColumn(page), `${list} at ${width}px`).toEqual([])
      expect.soft(await sideways(page), `${list} at ${width}px`).toBeLessThanOrEqual(0)
    }
  }
})

test('no word is split across two lines on a character sheet', async ({ page }) => {
  await buildBard(page)
  await page.locator('.half-dark').getByRole('link', { name: 'Done' }).click()
  for (const tab of ['Play', 'Features', 'Gear', 'Story', 'Log'] as const) {
    await toTab(page, tab)
    await whole(page, `the sheet’s ${tab} page`)
  }
})
