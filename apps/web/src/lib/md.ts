import { Marked } from 'marked'

/** A URL fragment for a heading: "Rolling Dice" -> "rolling-dice". */
export function anchor(text: string): string {
  // The renderer passes HTML ("Hope &amp; Fear"), the contents and search pass the raw text
  // ("Hope & Fear"): entities go the way their characters do, so both give the same anchor.
  return text
    .toLowerCase()
    .replace(/&(#39|#x27|rsquo|apos);/g, '')
    .replace(/&[#a-z0-9]+;/g, ' ')
    .replace(/<[^>]+>|[*_’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** Anchors for the headings of one text, in its order: a name that comes again is numbered. */
function numbered(): (heading: string) => string {
  const seen = new Map<string, number>()
  return heading => {
    const id = anchor(heading)
    const times = (seen.get(id) ?? 0) + 1
    seen.set(id, times)
    return times > 1 ? `${id}-${times}` : id
  }
}
/** The text being drawn has its own (`md`), and how far its headings move up. */
let idOf = numbered()
let lift = 0

/** The sections (`###`) of a text, each with the id `md` gives its heading. */
export function sections(text: string): { name: string; id: string }[] {
  const id = numbered()
  return [...text.matchAll(/^(#{1,6}) (.+)$/gm)]
    .map(([, depth = '', name = '']) => ({ depth, name: name.replace(/[*_]/g, ''), id: id(name) }))
    .filter(h => h.depth === '###')
    .map(({ name, id }) => ({ name, id }))
}

const escaped = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Whether a browser on this site would open `href` as a web page: never `javascript:` or `data:`. */
function opens(href: string): boolean {
  try {
    return /^https?:$/.test(new URL(href, 'https://duality.town').protocol)
  } catch {
    return false
  }
}

/** One tier's value in a weapon or armor table: "Tier 2: d8+4 phy", "Tier 1: 5/11". */
const TIER_VALUE = /Tier \d: \S+(?: (?:phy|mag))?/g

const marked = new Marked({
  gfm: true,
  // A tier's value stays on one line ("Tier 1: d8+1 phy Tier / 2:" does not read).
  walkTokens(token) {
    if (token.type === 'text' && /^Tier 1: .* Tier 2: /.test(token.text)) {
      token.text = token.text.replace(TIER_VALUE, (value: string) =>
        value.replaceAll(' ', '\u00a0')
      )
    }
  },
  // A GM's own rules are drawn on every player's page. HTML is never read as HTML, so all of it
  // is text, which is escaped: reading it and escaping it later lets what follows a `<kbd>` through.
  tokenizer: {
    html: () => undefined,
    tag: () => undefined
  },
  renderer: {
    link({ href, tokens }) {
      const html = this.parser.parseInline(tokens)
      return opens(href) ? `<a href="${escaped(href.replace(/&amp;/g, '&'))}">${html}</a>` : html
    },
    // A feature's name in a run of rules (***Name:***) is bold alone, as everywhere.
    em({ tokens }) {
      const only = tokens.length === 1 && tokens[0]?.type === 'strong'
      return only ? this.parser.parseInline(tokens) : false
    },
    // The SRD has no pictures, and one in a GM's rule would have every player's browser fetch it.
    image({ text }) {
      return escaped(text)
    },
    // A table cell of sentences, not a value, is marked for the stylesheet's measure.
    tablecell({ header, text, tokens }) {
      if (header || text.length < 80) return false
      return `<td class="prose-cell">${this.parser.parseInline(tokens)}</td>\n`
    },
    heading({ tokens, depth }) {
      const html = this.parser.parseInline(tokens)
      const at = Math.max(2, depth - lift)
      return `<h${at} id="${idOf(html)}">${html}</h${at}>\n`
    }
  }
})

/** SRD Markdown (bold, italic, lists, ### headings, tables) to HTML. A GM's own text goes through it too, so raw HTML never does.
 *  `top` is the heading its sections (`###`) are: 2 where the text is a page's own. */
export function md(text: string, top: 2 | 3 = 3): string {
  idOf = numbered()
  lift = 3 - top
  return marked.parse(text, { async: false })
}

/** One line of SRD Markdown, without a wrapping paragraph. */
export function mdInline(text: string): string {
  return marked.parseInline(text, { async: false })
}
