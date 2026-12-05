import { Marked } from 'marked'

/** A URL fragment for a heading: "Rolling Dice" -> "rolling-dice". */
export function anchor(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]+>|[*_’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

const marked = new Marked({
  gfm: true,
  renderer: {
    heading({ tokens, depth }) {
      const html = this.parser.parseInline(tokens)
      return `<h${depth} id="${anchor(html)}">${html}</h${depth}>\n`
    },
  },
})

/** SRD Markdown (bold, italic, lists, ### headings, tables) to HTML. The data is ours, not user input. */
export function md(text: string): string {
  return marked.parse(text, { async: false })
}

/** One line of SRD Markdown, without a wrapping paragraph. */
export function mdInline(text: string): string {
  return marked.parseInline(text, { async: false })
}
