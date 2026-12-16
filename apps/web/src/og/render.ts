/**
 * Draws a link preview image (1200×630 PNG) from a `Preview`, at build time and in dev only, with
 * the kit's renderer (`kithtown/astro/og`: Satori and resvg in Node, never in the Worker).
 *
 * The look is the site's own (style E "Hero's Sheet": paper, plum, gold, League Spartan and
 * Montserrat), with our own domain icons and logo. No official art, card frame or trade dress
 * (DPCGL §1.5), and the compatibility line on every image.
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
  tint,
} from 'kithtown/astro/og'
import type { Preview } from './preview'

export const WIDTH = PREVIEW_WIDTH
export const HEIGHT = PREVIEW_HEIGHT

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

const font = (file: string) => packageFile(`@fontsource/${file}`, import.meta.url)
const publicFile = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../public/${path}`, import.meta.url)))

const FONTS = (): PreviewFont[] => [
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

let logo: string | undefined
const logoUri = () => {
  logo ??= dataUri('image/svg+xml', publicFile('favicon.svg'))
  return logo
}

/** A domain icon in white: the icons are masks (shape in alpha), recoloured as the site does with CSS. */
const icons = new Map<string, Promise<string>>()
function domainIcon(domain: string): Promise<string> {
  let uri = icons.get(domain)
  if (!uri) {
    uri = tint(publicFile(`domains/${domain}.png`), 'image/png', '#ffffff', 350)
    icons.set(domain, uri)
  }
  return uri
}

async function tree(p: Preview): Promise<PreviewNode> {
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
        ? img(await domainIcon(p.domain), 190)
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

/** The preview as a PNG, drawn by the kit (`kithtown/astro/og`) with this site's look. */
export const renderPreview: (p: Preview) => Promise<Uint8Array> = previewRenderer({
  fonts: FONTS,
  draw: tree,
})
