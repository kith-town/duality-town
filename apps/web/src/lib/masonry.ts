/**
 * Masonry for every grid of cards (`.masonry`, styles in `global.css`).
 *
 * Each card keeps its own height and goes into the column that frees up first,
 * in source order, so reading, tab and screen-reader order all run top to bottom,
 * left to right, as the cards appear. The grid gets short rows (`data-lanes`,
 * `--lane`) and each card spans as many as its height needs (`--rows`).
 *
 * A card keeps its column (`--col`) while the same cards show at the same width:
 * one that opens pushes down only what is under it, and never sends a neighbour
 * across the page. CSS grid lanes place cards afresh each time, so they are not
 * used. Without script, or with one column, the grid is the plain grid it was.
 * Print ignores all of it: the rules sit under `@media screen`.
 */

/** Grids are capped near this many rows (some engines cap a grid at 1000 lines). */
const MAX_ROWS = 900

type Grid = {
  el: HTMLElement
  gap: number
  width: number
  /** The cards last given columns, how many columns there were, and the grid's width then. */
  placed?: { items: HTMLElement[]; columns: number; width: number }
}

export function layOut(g: Grid): void {
  const { el } = g
  const width = el.clientWidth
  // Counted on the plain grid: a card still in column 3 would keep a third one alive.
  if (g.placed?.width !== width) delete el.dataset.lanes
  const style = getComputedStyle(el)
  // The gap between cards, read while the grid is plain (the lanes set its row gap to 0)
  // and each time it is, because the page's own styles can arrive after the grid.
  if (el.dataset.lanes === undefined) g.gap = Number.parseFloat(style.rowGap) || 0
  const columns = style.gridTemplateColumns.split(' ').filter(Boolean).length
  const items = [...el.children].filter(
    (c): c is HTMLElement => c instanceof HTMLElement && c.offsetParent !== null
  )
  if (columns < 2 || style.display === 'none' || items.length < 2) {
    delete el.dataset.lanes
    delete g.placed
    return
  }
  const heights = items.map(c => c.getBoundingClientRect().height)
  const total = heights.reduce((sum, h) => sum + h + g.gap, 0)
  const lane = Math.max(4, Math.ceil(total / columns / MAX_ROWS))
  el.style.setProperty('--lane', `${lane}px`)
  const spans = heights.map(h => Math.max(1, Math.ceil((h + g.gap) / lane)))
  items.forEach((c, i) => {
    c.style.setProperty('--rows', String(spans[i]))
  })
  const kept =
    g.placed?.columns === columns &&
    g.placed.items.length === items.length &&
    g.placed.items.every((c, i) => c === items[i])
  if (!kept) {
    const ends = new Array<number>(columns).fill(0)
    items.forEach((c, i) => {
      const column = ends.indexOf(Math.min(...ends))
      ends[column] = (ends[column] ?? 0) + (spans[i] ?? 1)
      c.style.setProperty('--col', String(column + 1))
    })
    g.placed = { items, columns, width }
  }
  el.dataset.lanes = ''
}

/** Watches the page for `.masonry` grids, including those React adds later. */
export function startMasonry(root: HTMLElement = document.body): void {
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

  const sizes = new ResizeObserver(entries => {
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
    const g: Grid = { el, gap: 0, width: -1 }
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
  new MutationObserver(records => {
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
