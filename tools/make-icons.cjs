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

/**
 * The favicon is the split die in Kith.town's sign frame (kith-town/kith-town `brand/README.md`,
 * "kith-icon-frame-*"; Jrvs picked it on Dec 16): the plum and gold ground fills the frame only,
 * transparent outside it. Its ground is the `dt-split` group, clipped to the frame's outline.
 */
const SPLIT = /<g clip-path="url\(#dt-ground\)" id="dt-split">(.*?)<\/g>/
const split = favicon.match(SPLIT)
if (!split) throw new Error('favicon.svg: expected the dt-split ground group')

/**
 * The icon with square corners and no transparency, for platforms that cut their own shape: the
 * split ground runs to every edge. `scale` shrinks the frame and die about the centre: a maskable
 * icon may be cropped to a circle of 40% radius, and the frame's corners reach 55% of the tile, so
 * they are drawn at 72% there.
 */
const fullBleed = (scale) => {
  const [head, rest] = favicon.split(split[0])
  const art = rest.replace('</svg>', '').trim()
  return `${head}${split[1]}<g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${art}</g></svg>`
}

const ICONS = [
  { file: 'icons/icon-192.png', size: 192, svg: favicon, transparent: true },
  { file: 'icons/icon-512.png', size: 512, svg: favicon, transparent: true },
  { file: 'icons/icon-maskable-512.png', size: 512, svg: fullBleed(0.72), transparent: false },
  { file: 'apple-touch-icon.png', size: 180, svg: fullBleed(1), transparent: false },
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
