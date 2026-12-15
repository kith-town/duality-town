import { describe, expect, test } from 'bun:test'
import { COMPONENT_EMBED_MAX_BYTES, componentEmbedBytes } from 'kithtown/bot/components'
import { message } from '../components'
import { entryEmbed } from '../embed'
import { entries, urlOf } from '../reference'

describe('entryEmbed', () => {
  test('every entry has an embed within Discord’s budget, with only link buttons', () => {
    const missing: string[] = []
    for (const e of entries()) {
      const json = entryEmbed(e.collection, e.slug)
      if (!json) {
        missing.push(`${e.collection}/${e.slug}`)
        continue
      }
      expect(componentEmbedBytes(json)).toBeLessThanOrEqual(COMPONENT_EMBED_MAX_BYTES)
      expect(json).not.toContain('custom_id')
      // The title, the source and the link survive any cut.
      expect(json).toContain(`## ${e.name}`)
      expect(json).toContain('Daggerheart™ Compatible')
      expect(json).toContain(urlOf(e))
    }
    expect(missing).toEqual([])
  })

  test('is the lookup card: the name, and a link to the page', () => {
    const [first] = entries()
    if (!first) throw new Error('no entries')
    const json = JSON.parse(entryEmbed(first.collection, first.slug) ?? '{}')
    expect(json.component.type).toBe(17)
    expect(JSON.stringify(json)).toContain(first.name)
    expect(JSON.stringify(json)).toContain(urlOf(first))
  })

  test('is undefined for an entry that does not exist', () => {
    expect(entryEmbed('classes', 'no-such-class')).toBeUndefined()
  })
})

describe('message', () => {
  test('writes no empty row when every button is over Discord’s limits', () => {
    const reply = message({
      accent: 0,
      blocks: [
        { kind: 'text', content: 'Hi' },
        { kind: 'buttons', buttons: [{ label: 'X', customId: 'x'.repeat(101) }] },
        { kind: 'buttons', buttons: [] },
      ],
    })
    expect(reply.components[0].components).toEqual([{ type: 10, content: 'Hi' }])
  })
})
