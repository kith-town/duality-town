import { describe, expect, test } from 'bun:test'
import { all, COLLECTIONS, type CollectionName } from 'daggerheart-reference'
import { anchor, md } from '../md'

/** Every string in the SRD data, with where it came from. */
function strings(value: unknown, path: string, out: [string, string][] = []): [string, string][] {
  if (typeof value === 'string') out.push([path, value])
  else if (Array.isArray(value))
    value.forEach((v, i) => {
      strings(v, `${path}[${i}]`, out)
    })
  else if (value && typeof value === 'object')
    for (const [k, v] of Object.entries(value)) strings(v, `${path}.${k}`, out)
  return out
}

const data = Object.fromEntries(
  (Object.keys(COLLECTIONS) as CollectionName[]).map((name) => [name, all(name)]),
)

describe('SRD Markdown', () => {
  test('every bold and italic mark closes: no stray asterisks on the page', () => {
    const stray = strings(data, 'data')
      .filter(([, s]) => s.includes('*'))
      .filter(([, s]) =>
        md(s)
          .replace(/<[^>]+>/g, '')
          .includes('*'),
      )
      .map(([path]) => path)
    expect(stray).toEqual([])
  })

  test('a bullet whose label wraps in the PDF stays one bullet', () => {
    const split = strings(data, 'data')
      .filter(([, s]) => /\n- [^\n]*\n\n\**[a-z]/.test(s))
      .map(([path]) => path)
    expect(split).toEqual([])
  })

  test('PDF bullet glyphs become Markdown list items', () => {
    const glyphs = strings(data, 'data')
      .filter(([, s]) => /(^|\n)[•◦▪●→]|[•◦▪●]/.test(s))
      .map(([path]) => path)
    expect(glyphs).toEqual([])
  })
})

describe('anchor', () => {
  test('the raw heading and its rendered HTML give the same anchor', () => {
    for (const raw of [
      'Hit Points & Damage Thresholds',
      'An Adversary’s Experience',
      "The GM's Turn",
    ]) {
      const id = md(`### ${raw}`).match(/id="([^"]+)"/)?.[1]
      expect(id).toBe(anchor(raw))
    }
  })

  test('every rules heading in the contents and search lands on a heading id', () => {
    const missed = all('rules').flatMap((r) => {
      const ids = new Set([...md(r.body).matchAll(/id="([^"]+)"/g)].map((m) => m[1]))
      return [...r.body.matchAll(/^### (.+)$/gm)]
        .map((m) => anchor(m[1] ?? ''))
        .filter((a) => !ids.has(a))
        .map((a) => `${r.slug}#${a}`)
    })
    expect(missed).toEqual([])
  })
})
