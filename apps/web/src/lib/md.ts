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

const marked = new Marked({
  gfm: true,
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
    // The SRD has no pictures, and one in a GM's rule would have every player's browser fetch it.
    image({ text }) {
      return escaped(text)
    },
    heading({ tokens, depth }) {
      const html = this.parser.parseInline(tokens)
      return `<h${depth} id="${anchor(html)}">${html}</h${depth}>\n`
    }
  }
})

/** SRD Markdown (bold, italic, lists, ### headings, tables) to HTML. A GM's own text goes through it too, so raw HTML never does. */
export function md(text: string): string {
  return marked.parse(text, { async: false })
}

/** One line of SRD Markdown, without a wrapping paragraph. */
export function mdInline(text: string): string {
  return marked.parseInline(text, { async: false })
}
