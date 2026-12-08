/**
 * Masonry for every grid of cards (`.masonry`, styles in `global.css`).
 *
 * Each card keeps its own height and goes into the column that frees up first,
 * in source order, so reading, tab and screen-reader order all run top to bottom,
 * left to right, as the cards appear. A browser with CSS grid lanes
 * (`display: grid-lanes`) does this itself and this module does nothing.
 * Elsewhere the grid gets short rows (`data-lanes`, `--lane`) and each card spans
 * as many as its height needs (`--rows`); grid's own sparse auto-placement then
 * never places a card above the one before it. Without script, or with one
 * column, the grid is the plain grid it was. Print ignores all of it: the rules
 * sit under `@media screen`.
 */

/** Grids are capped near this many rows (some engines cap a grid at 1000 lines). */
const MAX_ROWS = 900

type Grid = { el: HTMLElement; gap: number; width: number }

export function layOut(g: Grid): void {
  const { el } = g
  const style = getComputedStyle(el)
  const columns = style.gridTemplateColumns.split(' ').filter(Boolean).length
  const items = [...el.children].filter(
    (c): c is HTMLElement => c instanceof HTMLElement && c.offsetParent !== null,
  )
  if (columns < 2 || style.display === 'none' || items.length < 2) {
    delete el.dataset.lanes
    return
  }
  const heights = items.map((c) => c.getBoundingClientRect().height)
  const total = heights.reduce((sum, h) => sum + h + g.gap, 0)
  const lane = Math.max(4, Math.ceil(total / columns / MAX_ROWS))
  el.style.setProperty('--lane', `${lane}px`)
  items.forEach((c, i) => {
    const rows = Math.ceil(((heights[i] ?? 0) + g.gap) / lane)
    c.style.setProperty('--rows', String(Math.max(1, rows)))
  })
  el.dataset.lanes = ''
}

/** Watches the page for `.masonry` grids, including those React adds later. */
export function startMasonry(root: HTMLElement = document.body): void {
  if (typeof CSS !== 'undefined' && CSS.supports('display', 'grid-lanes')) return
  const grids = new Map<HTMLElement, Grid>()
  let queued = new Set<Grid>()
  let frame = 0
  const flush = () => {
    frame = 0
    const now = queued
    queued = new Set()
    for (const g of now) if (g.el.isConnected) layOut(g)
  }
  const queue = (g: Grid) => {
    queued.add(g)
    if (!frame) frame = requestAnimationFrame(flush)
  }

  const sizes = new ResizeObserver((entries) => {
    for (const e of entries) {
      const target = e.target as HTMLElement
      const own = grids.get(target)
      if (own) {
        // The grid's own height follows its cards; only a new width changes the columns.
        const width = Math.round(e.contentRect.width)
        if (width !== own.width) {
          own.width = width
          queue(own)
        }
        continue
      }
      const parent = target.parentElement && grids.get(target.parentElement)
      if (parent) queue(parent)
    }
  })

  const watch = (el: HTMLElement) => {
    if (grids.has(el)) return
    // The gap between cards, read before the lanes set the grid's own row gap to 0.
    const gap = Number.parseFloat(getComputedStyle(el).rowGap) || 0
    const g: Grid = { el, gap, width: -1 }
    grids.set(el, g)
    sizes.observe(el)
    for (const c of el.children) sizes.observe(c)
  }
  const forget = (el: HTMLElement) => {
    sizes.unobserve(el)
    for (const c of el.children) sizes.unobserve(c)
    grids.delete(el)
  }
  const scan = (node: Node) => {
    if (!(node instanceof HTMLElement)) return
    if (node.classList.contains('masonry')) watch(node)
    for (const el of node.querySelectorAll<HTMLElement>('.masonry')) watch(el)
  }

  scan(root)
  new MutationObserver((records) => {
    for (const r of records) {
      const grid = r.target instanceof HTMLElement ? grids.get(r.target) : undefined
      if (grid) {
        // Cards added to or taken from a grid.
        for (const n of r.addedNodes) if (n instanceof HTMLElement) sizes.observe(n)
        for (const n of r.removedNodes) if (n instanceof HTMLElement) sizes.unobserve(n)
        queue(grid)
      }
      for (const n of r.addedNodes) scan(n)
      for (const n of r.removedNodes) {
        if (!(n instanceof HTMLElement)) continue
        for (const el of grids.keys()) if (!el.isConnected && n.contains(el)) forget(el)
      }
    }
  }).observe(root, { childList: true, subtree: true })
}
