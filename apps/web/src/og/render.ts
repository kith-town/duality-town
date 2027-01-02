/**
 * Draws a link preview image (1200×630 PNG) from a `Preview`, at build time and in dev only, with
 * the kit's renderer (`kithtown/astro/og`: Satori and resvg in Node, never in the Worker).
 *
 * It is the page in small (styles/halves.css): the header's plum band over a gold line, the dark
 * half with the name and its figures, the light one with the text on a block, tinted when it
 * belongs to a domain, and the gold d12 on the seam. Our own domain icons and mark: no official
 * art, card frame or trade dress (DPCGL §1.5), and the compatibility line on every image.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  dataUri,
  h,
  img,
  PREVIEW_HEIGHT,
  PREVIEW_WIDTH,
  type PreviewFont,
  type PreviewNode,
  packageFile,
  previewRenderer,
  tint
} from 'kithtown/astro/og'
import type { Preview } from './preview'

export const WIDTH = PREVIEW_WIDTH
export const HEIGHT = PREVIEW_HEIGHT

/** As `:root` and `.half-dark` in styles/global.css and styles/halves.css. */
const C = {
  dark: '#2e2147',
  onDark: '#fffdf8',
  softDark: '#c5bbda',
  light: '#fffdf8',
  ink: '#241a33',
  inkMuted: '#5e5470',
  /** `--block`: 5% of the ink on the light half. */
  block: '#f4f2ee',
  gold: '#e8c36a'
}
/** As `--domain-*` and `--tint-*` in global.css. */
const DOMAIN: Record<string, { color: string; tint: string }> = {
  arcana: { color: '#7b4fd6', tint: '#ebe0ff' },
  blade: { color: '#c4372f', tint: '#ffdeda' },
  bone: { color: '#8c939e', tint: '#e4e8ec' },
  codex: { color: '#2f6fd0', tint: '#d5eafc' },
  grace: { color: '#d6479a', tint: '#ffe0ee' },
  midnight: { color: '#4a4f78', tint: '#dadff5' },
  sage: { color: '#3f9b58', tint: '#d8f0dc' },
  splendor: { color: '#d9a520', tint: '#f5eac8' },
  valor: { color: '#e0782a', tint: '#fce6d2' },
  dread: { color: '#2e2147', tint: '#ecdbe8' },
  blood: { color: '#8f1027', tint: '#fbdce1' }
}

const font = (file: string) => packageFile(`@fontsource/${file}`, import.meta.url)
const publicFile = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../public/${path}`, import.meta.url)))

const FONTS = (): PreviewFont[] => [
  {
    name: 'League Spartan',
    data: font('league-spartan/files/league-spartan-latin-800-normal.woff'),
    weight: 800
  },
  {
    name: 'Montserrat',
    data: font('montserrat/files/montserrat-latin-400-normal.woff'),
    weight: 400
  },
  {
    name: 'Montserrat',
    data: font('montserrat/files/montserrat-latin-600-normal.woff'),
    weight: 600
  },
  {
    name: 'Montserrat',
    data: font('montserrat/files/montserrat-latin-700-normal.woff'),
    weight: 700
  }
]

/** The mark in gold on the dark ground, as `components/Mark.astro` draws it. */
const MARK = dataUri(
  'image/svg+xml',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="5 4 54 56" fill="${C.gold}" stroke="${C.gold}" stroke-width="3" stroke-linejoin="round"><polygon points="32,7 46.69,11.77 55.78,24.27 55.78,39.73 46.69,52.23 32,57 17.31,52.23 8.22,39.73 8.22,24.27 17.31,11.77" fill="${C.dark}"/><polygon points="32,7 46.69,11.77 55.78,24.27 55.78,39.73 46.69,52.23 32,57" stroke="none"/><path d="M32 7V57"/></svg>`
)

/** A domain icon in its colour: the icons are masks (shape in alpha), recoloured as the site does with CSS. */
const icons = new Map<string, Promise<string>>()
function domainIcon(domain: string, color: string): Promise<string> {
  let uri = icons.get(domain)
  if (!uri) {
    uri = tint(publicFile(`domains/${domain}.png`), 'image/png', color, 350)
    icons.set(domain, uri)
  }
  return uri
}

const BAND = 84
const SIDE = 500
const PAD = 56
const SEAL = 112

const heading = (size: number) => ({
  fontFamily: 'League Spartan',
  fontWeight: 800 as const,
  fontSize: size
})

/** The name's size: the largest its longest word and its length leave room for on the dark half. */
function titleSize(title: string): number {
  const longest = Math.max(...title.split(/[\s-]+/).map(w => w.length))
  const bySize = title.length > 30 ? 48 : title.length > 18 ? 56 : 68
  return Math.min(bySize, Math.floor((SIDE - PAD - SEAL / 2) / (longest * 0.62)))
}

/** The text's size: a short line fills the light half as a long one does. */
const bodySize = (body: string) => (body.length > 200 ? 27 : body.length > 110 ? 32 : 38)

/** On the seam: the mark, or an entry's tier, its word on the dark half and its number on the light. */
function seal(tier?: number): PreviewNode {
  return h(
    'div',
    {
      position: 'absolute',
      left: SIDE - SEAL / 2,
      top: BAND + 40,
      width: SEAL,
      height: SEAL,
      display: 'flex'
    },
    tier === undefined && img(MARK, SEAL),
    tier !== undefined &&
      h(
        'div',
        {
          position: 'absolute',
          top: 0,
          left: 0,
          width: SEAL,
          height: SEAL,
          display: 'flex',
          alignItems: 'center'
        },
        h(
          'div',
          {
            width: SEAL / 2,
            display: 'flex',
            justifyContent: 'center',
            fontSize: 18,
            fontWeight: 700,
            color: C.gold
          },
          'Tier'
        ),
        h(
          'div',
          {
            width: SEAL / 2,
            display: 'flex',
            justifyContent: 'center',
            paddingRight: 8,
            color: C.ink,
            ...heading(48)
          },
          String(tier)
        )
      )
  )
}

async function tree(p: Preview): Promise<PreviewNode> {
  const domain = p.domain ? DOMAIN[p.domain] : undefined
  // The heading font has no glyph for the SRD's non-breaking hyphen.
  const title = p.title.replace(/\u2011/g, '-')
  const figure = p.stats.some(s => s.value.length > 5) ? 30 : 42
  return h(
    'div',
    {
      position: 'relative',
      width: WIDTH,
      height: HEIGHT,
      display: 'flex',
      flexDirection: 'column',
      background: C.light,
      fontFamily: 'Montserrat',
      color: C.ink
    },
    h(
      'div',
      {
        height: BAND,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        paddingLeft: PAD,
        background: C.dark,
        borderBottom: `4px solid ${C.gold}`,
        color: C.onDark,
        ...heading(32)
      },
      img(MARK, 44),
      h('div', { display: 'flex' }, 'DUALITY', h('span', { color: C.softDark }, '.TOWN'))
    ),
    h(
      'div',
      { flex: 1, display: 'flex' },
      h(
        'div',
        {
          width: SIDE - PAD,
          display: 'flex',
          flexDirection: 'column',
          padding: `48px 0 44px ${PAD}px`,
          background: C.dark,
          color: C.onDark
        },
        h(
          'div',
          {
            width: SIDE - PAD - SEAL / 2,
            lineHeight: 1.02,
            lineClamp: 4,
            ...heading(titleSize(title))
          },
          title
        ),
        h(
          'div',
          {
            width: SIDE - PAD - SEAL / 2,
            marginTop: 14,
            fontSize: 24,
            fontWeight: 600,
            lineHeight: 1.3,
            color: C.softDark
          },
          p.kicker
        ),
        h('div', { flex: 1 }),
        p.stats.length > 0 &&
          h(
            'div',
            { display: 'flex', flexWrap: 'wrap', columnGap: 24, rowGap: 14, paddingRight: 16 },
            ...p.stats.map(s =>
              h(
                'div',
                { display: 'flex', flexDirection: 'column' },
                h('div', { lineHeight: 1.1, ...heading(figure) }, s.value),
                h('div', { fontSize: 19, color: C.softDark }, s.label)
              )
            )
          )
      ),
      h(
        'div',
        {
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: `36px ${PAD}px 28px 84px`
        },
        h(
          'div',
          {
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            padding: '22px 30px',
            background: domain?.tint ?? C.block,
            borderRadius: 16
          },
          p.domain && domain && img(await domainIcon(p.domain, domain.color), 52),
          h('div', { fontSize: bodySize(p.body), lineHeight: 1.4 }, p.body)
        ),
        h(
          'div',
          { fontSize: 18, color: C.inkMuted },
          'Daggerheart™ Compatible. Terms at Daggerheart.com.'
        )
      )
    ),
    !domain && seal(p.tier)
  )
}

/** The preview as a PNG, drawn by the kit (`kithtown/astro/og`) with this site's look. */
export const renderPreview: (p: Preview) => Promise<Uint8Array> = previewRenderer({
  fonts: FONTS,
  draw: tree
})
