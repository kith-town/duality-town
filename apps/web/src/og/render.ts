/**
 * Draws a link preview image (1200×630 PNG) from a `Preview`, at build time and in dev only:
 * Satori lays it out as SVG and resvg rasterises it, both in Node, never in the Worker.
 *
 * The look is the site's own (style E "Hero's Sheet": paper, plum, gold, League Spartan and
 * Montserrat), with our own domain icons and logo. No official art, card frame or trade dress
 * (DPCGL §1.5), and the compatibility line on every image.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { Resvg, renderAsync } from '@resvg/resvg-js'
import satori from 'satori'
import type { Preview } from './preview'

export const WIDTH = 1200
export const HEIGHT = 630

const C = {
  page: '#efe6d1',
  paper: '#f5f0e4',
  ink: '#241a33',
  inkSoft: '#3d3350',
  inkMuted: '#5e5470',
  plum: '#2e2147',
  plumTint: '#c5bbda',
  gold: '#e8c36a',
  rule: '#ddd3bd',
}
/** As `--domain-*` in global.css. */
const DOMAIN: Record<string, string> = {
  arcana: '#7b4fd6',
  blade: '#c4372f',
  bone: '#8c939e',
  codex: '#2f6fd0',
  grace: '#d6479a',
  midnight: '#4a4f78',
  sage: '#3f9b58',
  splendor: '#d9a520',
  valor: '#e0782a',
  dread: '#2e2147',
}

const require = createRequire(import.meta.url)
const font = (file: string) => readFileSync(require.resolve(`@fontsource/${file}`))
const publicFile = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../public/${path}`, import.meta.url)))

let fonts: Parameters<typeof satori>[1]['fonts'] | undefined
function loadFonts() {
  fonts ??= [
    {
      name: 'League Spartan',
      data: font('league-spartan/files/league-spartan-latin-800-normal.woff'),
      weight: 800,
    },
    {
      name: 'Montserrat',
      data: font('montserrat/files/montserrat-latin-400-normal.woff'),
      weight: 400,
    },
    {
      name: 'Montserrat',
      data: font('montserrat/files/montserrat-latin-600-normal.woff'),
      weight: 600,
    },
    {
      name: 'Montserrat',
      data: font('montserrat/files/montserrat-latin-700-normal.woff'),
      weight: 700,
    },
  ]
  return fonts
}

const dataUri = (mime: string, data: Buffer | string) =>
  `data:${mime};base64,${Buffer.from(data).toString('base64')}`

let logo: string | undefined
const logoUri = () => {
  logo ??= dataUri('image/svg+xml', publicFile('favicon.svg'))
  return logo
}

/** A domain icon in white: the icons are masks (shape in alpha), recoloured as the site does with CSS. */
const icons = new Map<string, string>()
function domainIcon(domain: string): string {
  let uri = icons.get(domain)
  if (!uri) {
    const png = dataUri('image/png', publicFile(`domains/${domain}.png`))
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="350" height="350"><filter id="w"><feFlood flood-color="#ffffff"/><feComposite in2="SourceAlpha" operator="in"/></filter><image width="350" height="350" xlink:href="${png}" filter="url(#w)"/></svg>`
    uri = dataUri('image/png', new Resvg(svg).render().asPng())
    icons.set(domain, uri)
  }
  return uri
}

/** A Satori node, without JSX. */
type Node = { type: string; props: Record<string, unknown> }
const h = (
  type: string,
  style: Record<string, unknown>,
  ...children: (Node | string | false | undefined)[]
): Node => ({
  type,
  props: { style, children: children.filter((c) => c !== false && c !== undefined) },
})
const img = (src: string, size: number): Node => ({
  type: 'img',
  props: { src, width: size, height: size, style: { width: size, height: size } },
})

function tree(p: Preview): Node {
  const accent = (p.domain && DOMAIN[p.domain]) ?? C.plum
  const titleSize = p.title.length > 30 ? 58 : p.title.length > 18 ? 68 : 80
  return h(
    'div',
    {
      width: WIDTH,
      height: HEIGHT,
      display: 'flex',
      background: C.page,
      fontFamily: 'Montserrat',
      color: C.ink,
    },
    // The side panel: the domain's colour and icon, or plum and the site's mark.
    h(
      'div',
      {
        width: 300,
        height: HEIGHT,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: accent,
        borderRight: `10px solid ${C.gold}`,
      },
      p.domain
        ? img(domainIcon(p.domain), 190)
        : h(
            'div',
            { display: 'flex', padding: 8, background: C.gold, borderRadius: 22 },
            img(logoUri(), 150),
          ),
    ),
    h(
      'div',
      { flex: 1, display: 'flex', flexDirection: 'column', padding: '52px 64px 40px 60px' },
      h(
        'div',
        {
          fontSize: 24,
          fontWeight: 700,
          letterSpacing: 2,
          textTransform: 'uppercase',
          color: p.domain ? accent : C.inkMuted,
        },
        p.kicker,
      ),
      h(
        'div',
        {
          marginTop: 10,
          fontFamily: 'League Spartan',
          fontWeight: 800,
          fontSize: titleSize,
          lineHeight: 1,
          color: C.plum,
          lineClamp: 2,
        },
        p.title,
      ),
      h('div', { marginTop: 22, width: 96, height: 6, background: C.gold, borderRadius: 3 }),
      p.body &&
        h(
          'div',
          {
            marginTop: 22,
            fontSize: 25,
            lineHeight: 1.45,
            color: C.inkSoft,
            lineClamp: p.stats.length ? 4 : 6,
          },
          p.body,
        ),
      h('div', { flex: 1 }),
      p.stats.length > 0 &&
        h(
          'div',
          { display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 26 },
          ...p.stats.map((s) =>
            h(
              'div',
              {
                display: 'flex',
                alignItems: 'baseline',
                gap: 8,
                padding: '8px 14px',
                background: C.paper,
                border: `2px solid ${C.rule}`,
                borderRadius: 10,
              },
              h(
                'div',
                {
                  fontSize: 15,
                  fontWeight: 700,
                  letterSpacing: 1,
                  textTransform: 'uppercase',
                  color: C.inkMuted,
                },
                s.label,
              ),
              h('div', { fontSize: 25, fontWeight: 700, color: C.plum }, s.value),
            ),
          ),
        ),
      h(
        'div',
        {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTop: `2px solid ${C.rule}`,
          paddingTop: 18,
        },
        h(
          'div',
          {
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            fontFamily: 'League Spartan',
            fontWeight: 800,
            fontSize: 28,
            color: C.plum,
          },
          img(logoUri(), 34),
          h('div', { display: 'flex' }, 'DUALITY', h('span', { color: C.inkMuted }, '.TOWN')),
        ),
        h(
          'div',
          { fontSize: 15, color: C.inkMuted },
          'Daggerheart™ Compatible. Terms at Daggerheart.com.',
        ),
      ),
    ),
  )
}

/** The preview as a PNG. */
export async function renderPreview(p: Preview): Promise<Buffer> {
  const svg = await satori(tree(p) as Parameters<typeof satori>[0], {
    width: WIDTH,
    height: HEIGHT,
    fonts: loadFonts(),
  })
  // Rasterised off the main thread, so a build can draw several at once (`integration.ts`).
  return (await renderAsync(svg, { fitTo: { mode: 'width', value: WIDTH } })).asPng()
}
