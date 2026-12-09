import { describe, expect, test } from 'bun:test'
import { SECTIONS } from '../../lib/collections'
import { all, bySlug } from '../../lib/srd'
import { EMBEDDABLE, embedPath, embedSnippet, isEmbeddable } from '../embed'
import { previews } from '../integration'
import { clip, ogPath, plain, previewOf } from '../preview'
import { HEIGHT, renderPreview, WIDTH } from '../render'

describe('preview text', () => {
  test('plain drops Markdown emphasis, headings and table rows', () => {
    expect(plain('**Spend 3 Hope** to *clear*\n### Heading\n| a | b |\nnext')).toBe(
      'Spend 3 Hope to clear next',
    )
  })

  test('clip cuts at a word and marks the cut', () => {
    expect(clip('short', 10)).toBe('short')
    const cut = clip('one two three four five six seven', 20)
    expect(cut.length).toBeLessThanOrEqual(20)
    expect(cut).toBe('one two three four…')
  })
})

describe('previews', () => {
  test('one image per reference page and rules section, plus the site and invite images, all distinct', () => {
    const paths = [...previews()].map(([p]) => p)
    const expected =
      2 + all('rules').length + SECTIONS.reduce((n, s) => n + all(s.collection).length, 0)
    expect(paths.length).toBe(expected)
    expect(new Set(paths).size).toBe(paths.length)
    expect(paths[0]).toBe(ogPath('site'))
    expect(paths[1]).toBe(ogPath('invite'))
  })

  test('every preview has a kind line, a name and text that fits', () => {
    for (const [path, p] of previews()) {
      expect(p.kicker, path).not.toBe('')
      expect(p.title, path).not.toBe('')
      expect(p.body.length, path).toBeLessThanOrEqual(260)
      expect(p.body, path).not.toMatch(/\*\*|\|/)
    }
  })

  test('a domain card shows its domain, type, level and recall cost', () => {
    const card = all('domain-cards')[0]
    if (!card) throw new Error('no cards')
    const p = previewOf('domain-cards', card)
    expect(p.domain).toBe(card.domain)
    expect(p.kicker).toContain(`Level ${card.level}`)
    expect(p.stats).toContainEqual({ label: 'Recall Cost', value: String(card.recallCost) })
  })

  test('an adversary shows its stat line', () => {
    const p = previewOf('adversaries', bySlug('adversaries', 'acid-burrower'))
    expect(p.kicker).toBe('Tier 1 Solo · Level 1')
    expect(p.stats.map((s) => s.label)).toEqual(['Difficulty', 'Thresholds', 'HP', 'Stress', 'ATK'])
  })

  test('renders a 1200×630 PNG', async () => {
    const card = all('domain-cards')[0]
    const png = await renderPreview(previewOf('domain-cards', card))
    expect([...png.subarray(1, 4)].map((b) => String.fromCharCode(b)).join('')).toBe('PNG')
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
    expect(view.getUint32(16)).toBe(WIDTH)
    expect(view.getUint32(20)).toBe(HEIGHT)
  })
})

describe('embeds', () => {
  test('every reference collection embeds as a card; rules pages do not', () => {
    expect([...EMBEDDABLE].sort() as string[]).toEqual(SECTIONS.map((s) => s.collection).sort())
    expect(isEmbeddable('weapons')).toBe(true)
    expect(isEmbeddable('rules')).toBe(false)
  })

  test('the snippet frames the embed page and escapes the name', () => {
    const adv = bySlug('adversaries', 'acid-burrower')
    if (!adv) throw new Error('no adversary')
    const html = embedSnippet('adversaries', { ...adv, name: 'A "quoted" <name>' })
    expect(html).toContain(`src="https://duality.town${embedPath('adversaries', adv.slug)}"`)
    expect(html).toContain('title="A &quot;quoted&quot; &lt;name> on Duality.town"')
    expect(html).toContain('<script async src="https://duality.town/embed.js"></script>')
  })
})
