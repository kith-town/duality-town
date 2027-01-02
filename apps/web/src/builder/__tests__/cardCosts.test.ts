import { expect, test } from 'bun:test'
import { COSTED, costsOf, shortOf, waitsFor } from '../cardCosts'
import { derive, newCharacter } from '../character'
import { DOMAIN_CARDS } from '../data'

/** The costs a card's text sets in bold, as the SRD does for what its player pays. */
const printed = (text: string): string[] =>
  [...text.matchAll(/\*\*(?:spend|mark) ([^*]*?)\s?(Hope|Stress)([^*]*)\*\*/gi)].map(
    ([, amount = '', pay]) => `${Number.parseInt(amount, 10) || 1} ${pay}`
  )
const unique = (list: string[]): string[] => [...new Set(list)].sort()

/** Costs the SRD leaves out of bold. */
const PLAIN: Record<string, string[]> = {
  'rune-ward': ['0 Hope'],
  'avatar-of-terror': ['1 Hope'],
  'blood-puppet': ['1 Hope'],
  splendortouched: ['1 Hope', '1 Stress']
}

test('every card is tagged with the Hope and Stress its text asks its player for', () => {
  for (const k of DOMAIN_CARDS)
    expect([k.slug, unique(costsOf(k.slug).map(c => `${c.least} ${c.pay}`))]).toEqual([
      k.slug,
      unique([...printed(k.text), ...(PLAIN[k.slug] ?? [])])
    ])
})

test('every tag is a card’s, and a spell it names is on that card', () => {
  const cards = new Map(DOMAIN_CARDS.map(k => [k.slug, k]))
  for (const slug of COSTED) {
    const k = cards.get(slug)
    expect([slug, !!k]).toEqual([slug, true])
    if (k?.type === 'grimoire')
      for (const { says } of costsOf(slug))
        expect(k.text).toContain(`***${says.split(': ')[0]}:***`)
  }
})

test('what a target marks is not a cost', () => {
  expect(costsOf('book-of-norai')).toEqual([])
})

test('a cost the player can’t pay says what they have', () => {
  const d = derive(newCharacter('x'))
  const [five] = costsOf('adjust-reality')
  const [two] = costsOf('chain-lightning')
  if (!five || !two) throw new Error('both cards cost something')
  expect(shortOf(five, { hope: 2, stress: 0, armor: 0 }, d)).toBe('you have 2')
  expect(shortOf(five, { hope: 5, stress: 0, armor: 0 }, d)).toBeNull()
  expect(shortOf(two, { hope: 0, stress: d.stress.value - 1, armor: 0 }, d)).toBe('1 slot left')
  expect(shortOf(two, { hope: 0, stress: d.stress.value - 2, armor: 0 }, d)).toBeNull()
})

test('Gracetouched can mark an Armor Slot in place of a Stress', () => {
  const grace = DOMAIN_CARDS.filter(k => k.domain === 'grace')
  const touched = grace.filter(k => k.slug === 'gracetouched')
  const rest = grace.filter(k => k.slug !== 'gracetouched')
  const bare = derive(newCharacter('x'))
  const d = { ...bare, armorScore: { ...bare.armorScore, value: 3 } }
  const [cost] = costsOf('notorious')
  if (!cost) throw new Error('Notorious costs a Stress')
  const full = { hope: 0, stress: d.stress.value, armor: 2 }
  const four = { ...d, loadout: [...touched, ...rest.slice(0, 3)] }
  expect(shortOf(cost, full, four)).toBeNull()
  expect(shortOf(cost, { ...full, armor: 3 }, four)).toBe('0 slots left')
  expect(shortOf(cost, full, { ...d, loadout: four.loadout.slice(0, 3) })).toBe('0 slots left')
})

test('a “-touched” card does nothing below 4 cards of its domain', () => {
  const of = (domain: string) => DOMAIN_CARDS.filter(k => k.domain === domain)
  for (const slug of ['bonetouched', 'dread-touched']) {
    const k = DOMAIN_CARDS.find(x => x.slug === slug)
    if (!k) throw new Error(`no ${slug}`)
    const rest = of(k.domain).filter(x => x !== k)
    expect(waitsFor(k, { loadout: [k, ...rest.slice(0, 2)] })).toMatch(
      /^needs 4 (Bone|Dread) cards$/
    )
    expect(waitsFor(k, { loadout: [k, ...rest.slice(0, 3)] })).toBeNull()
  }
  for (const k of of('blade').filter(x => x.slug !== 'bladetouched'))
    expect(waitsFor(k, { loadout: [k] })).toBeNull()
})
