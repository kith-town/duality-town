import { describe, expect, test } from 'bun:test'
import { decodeLinkCode, VELLUM_APP_URL } from 'kithtown'
import { type Character, derive, newCharacter } from '../character'
import { streamUrl, toStream } from '../stream'

function build(over: Partial<Character>, play: Partial<Character['play']> = {}): Character {
  const c = newCharacter('id')
  return { ...c, ...over, play: { ...c.play, ...play } }
}

describe('Show on stream', () => {
  const c = build(
    {
      name: 'Aisha',
      class: 'wizard',
      subclass: 'school-of-knowledge',
      ancestry: 'elf',
      community: 'loreborne',
    },
    { hp: 2, stress: 1, armor: 0, hope: 3, conditions: ['Hidden'] },
  )

  test('carries names, tracks, thresholds and conditions as Vellum reads them', () => {
    const d = derive(c)
    const s = toStream(c)
    expect(s.identity).toEqual({
      name: 'Aisha',
      class: 'Wizard',
      ancestry: 'Elf',
      subclass: 'School of Knowledge',
      community: 'Loreborne',
      level: 1,
    })
    expect(s.stats).toEqual({ hope: 3, hp: [0, 1], stress: [0], armorSlots: [] })
    expect(s.slotCounts).toEqual({
      hp: d.hp?.value ?? 0,
      stress: d.stress.value,
      armorSlots: d.armorScore.value,
    })
    expect(s.thresholds).toEqual({ major: d.major.value, severe: d.severe.value })
    expect(s.conditions.core).toEqual({ hidden: true, restrained: false, vulnerable: false })
  })

  test('full Stress makes the character Vulnerable, as on the sheet', () => {
    const full = { ...c, play: { ...c.play, stress: derive(c).stress.value } }
    expect(toStream(full).conditions.core.vulnerable).toBe(true)
  })

  test('a blank sheet still makes a link Vellum accepts', () => {
    const s = toStream(newCharacter('blank'))
    expect(s.identity.name).toBe('Unknown')
    expect(s.identity.class).toBe('Unknown')
  })

  test('the link opens Vellum with the character in ?c=', () => {
    const url = new URL(streamUrl(c))
    expect(`${url.origin}${url.pathname}`).toBe(VELLUM_APP_URL)
    expect(decodeLinkCode(url.searchParams.get('c') ?? '')).toEqual(toStream(c))
  })
})
