#!/usr/bin/env bun
/**
 * text-sizes — every size of text on the site is one of the `--fs-*` tokens in
 * `apps/web/src/styles/global.css`, so nothing is smaller than 12px and no page
 * makes up a size of its own. Print and the link-preview images have their own.
 */
import { Glob } from 'bun'

const SRC = new URL('../apps/web/src/', import.meta.url).pathname
/** In a drawing's own units, not the page's. */
const DRAWN = /\.seal\b/
/** Set for paper, or for a picture. */
const APART = /print|(^|\/)og\//

const allowed = (size: string): boolean => /^(var\(--fs-[a-z]+\)|inherit|0)$/.test(size.trim())

/** The size in a `font` shorthand: what stands before the `/` or the family. */
const inShorthand = (value: string): string =>
  value.match(/var\(--fs-[a-z]+\)/)?.[0] ??
  value.match(/(?:clamp|calc|min|max)\([^;]*\)|[\d.]+(?:px|r?em|pt|%|vw)/)?.[0] ??
  'inherit'

/** The declarations in one stylesheet whose size is none of the eight, by line. */
export const strays = (css: string): { line: number; text: string }[] => {
  const found: { line: number; text: string }[] = []
  // What a comment says is not a rule; its lines still count.
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' '))
  const open: string[] = []
  let from = 0
  for (const m of plain.matchAll(/[{};]/g)) {
    const said = plain.slice(from, m.index)
    const start = from + (said.length - said.trimStart().length)
    from = m.index + 1
    if (m[0] === '{') {
      open.push(said.trim())
      continue
    }
    const [, prop, value] = said.trim().match(/^(font-size|font)\s*:\s*([\s\S]+)$/) ?? []
    const exempt = open.some(o => DRAWN.test(o) || /^@media[^{]*\bprint\b/.test(o))
    if (prop && value && !exempt) {
      const size = prop === 'font' ? inShorthand(value) : value.replace(/!important/, '')
      if (!allowed(size))
        found.push({ line: plain.slice(0, start).split('\n').length, text: said.trim() })
    }
    if (m[0] === '}') open.pop()
  }
  return found
}

if (import.meta.main) {
  let bad = 0
  for (const file of [...new Glob('**/*.{css,astro}').scanSync(SRC)].sort()) {
    if (APART.test(file)) continue
    const text = await Bun.file(SRC + file).text()
    // Only the styles of a page: its script is not CSS. Blank the rest, so lines still count.
    const css = file.endsWith('.css')
      ? text
      : text.replace(/(^|<\/style>)[\s\S]*?(<style[^>]*>|$)/g, c => c.replace(/[^\n]/g, ' '))
    for (const s of strays(css)) {
      bad++
      console.error(`apps/web/src/${file}:${s.line}  ${s.text}`)
    }
  }
  if (bad) {
    console.error(
      `${bad} size${bad === 1 ? '' : 's'} of text outside the scale (--fs-* in global.css).`
    )
    process.exit(1)
  }
  console.log('Every size of text is one of the eight.')
}
