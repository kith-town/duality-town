/**
 * The app icons, drawn from `apps/web/public/favicon.svg` and written as PNGs beside it:
 * `bun tools/make-icons.cjs`. Re-run only when the favicon changes, and commit the result.
 *
 * CommonJS because it uses the Playwright that is installed on the machine, not a dependency
 * of this repo: Chromium rasterises the SVG, so nothing is added to the lockfile.
 */
const { readFileSync, mkdirSync } = require('node:fs')
const { join } = require('node:path')
const { chromium } = require('playwright')

const PUBLIC = join(__dirname, '..', 'apps', 'web', 'public')
const favicon = readFileSync(join(PUBLIC, 'favicon.svg'), 'utf8')

/** The favicon's two colours and its die: the two polygons, as drawn on its 64-unit square. */
const PLUM = '#2E2147'
const GOLD = '#E8C36A'
const die = favicon.match(/<polygon[^>]*\/>/g)
if (die?.length !== 2) throw new Error('favicon.svg: expected the two polygons of the die')

/**
 * The tile with square corners and no transparency, for platforms that cut their own shape.
 * `scale` shrinks the die about the centre: a maskable icon may be cropped to a circle of 40%
 * radius, and the die's own radius is 39% of the tile, so it is drawn smaller there.
 */
const fullBleed = (scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
  `<rect width="64" height="64" fill="${GOLD}"/><rect width="32" height="64" fill="${PLUM}"/>` +
  `<g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${die.join('')}</g></svg>`

const ICONS = [
  { file: 'icons/icon-192.png', size: 192, svg: favicon, transparent: true },
  { file: 'icons/icon-512.png', size: 512, svg: favicon, transparent: true },
  { file: 'icons/icon-maskable-512.png', size: 512, svg: fullBleed(0.72), transparent: false },
  { file: 'apple-touch-icon.png', size: 180, svg: fullBleed(0.86), transparent: false },
]

async function main() {
  mkdirSync(join(PUBLIC, 'icons'), { recursive: true })
  const browser = await chromium.launch()
  try {
    for (const { file, size, svg, transparent } of ICONS) {
      const page = await browser.newPage({
        viewport: { width: size, height: size },
        deviceScaleFactor: 1,
      })
      await page.setContent(
        `<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
      )
      await page.screenshot({ path: join(PUBLIC, file), omitBackground: transparent })
      await page.close()
      console.log(`${file} ${size}x${size}`)
    }
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
