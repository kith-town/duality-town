import { describe, expect, test } from 'bun:test'
import { derive, progress, REQUIRED_STEPS, startCards } from '../character'
import { find } from '../data'
import { finished, quickCharacter, READY_MADE, type Rng, readyMade } from '../quick'

/** A small seeded generator, so a failure can be replayed. */
function seeded(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const EXAMPLES = [
  { group: 'Backgrounds', items: ['Assassin', 'Merchant', 'Scholar'] },
  { group: 'Characteristics', items: ['Charming', 'Patient'] },
]

describe('quickCharacter', () => {
  const rolls = Array.from({ length: 400 }, (_, i) =>
    quickCharacter(`q${i}`, EXAMPLES, {}, seeded(i + 1)),
  )

  test('every roll is a finished level 1 character', () => {
    for (const c of rolls) {
      const p = progress(c)
      expect(REQUIRED_STEPS.filter((s) => !p[s])).toEqual([])
      expect(finished(c)).toBe(true)
      expect(c.levels).toEqual([])
      expect(c.name).not.toBe('')
    }
  })

  test('weapons fit the class: Spellcast trait for casters, nothing magic without one', () => {
    for (const c of rolls) {
      const cast = find.subclass(c.subclass)?.spellcastTrait ?? null
      const primary = find.weapon(c.primary)
      expect(primary?.tier).toBe(1)
      if (cast) expect(primary?.trait).toBe(cast)
      for (const w of [primary, find.weapon(c.secondary)])
        if (w && !cast) expect(w.damage.type).not.toContain('magic')
      if (primary?.burden === 'Two-Handed') expect(c.secondary).toBeNull()
      expect(c.primary).not.toContain('wheelchair')
    }
  })

  test('one level 1 card from each of the class’s domains, and Prepared’s third', () => {
    for (const c of rolls) {
      const domains = find.class(c.class)?.domains as string[]
      const cards = c.cards.map((s) => find.card(s))
      expect(cards.map((k) => k?.level)).toEqual(c.cards.length === 3 ? [1, 1, 1] : [1, 1])
      expect(c.cards.length).toBe(startCards(c))
      expect(new Set(c.cards).size).toBe(c.cards.length)
      expect(
        cards
          .slice(0, 2)
          .map((k) => k?.domain)
          .sort(),
      ).toEqual([...domains].sort())
      for (const k of cards) expect(domains).toContain(k?.domain as string)
    }
  })

  test('two different Experiences from the examples', () => {
    const all = EXAMPLES.flatMap((g) => g.items)
    for (const c of rolls) {
      expect(c.experiences[0]).not.toBe(c.experiences[1])
      for (const e of c.experiences) expect(all).toContain(e)
    }
  })

  test('rolls cover every class', () => {
    expect(new Set(rolls.map((c) => c.class)).size).toBe(13)
  })

  test('keeps what the player pinned', () => {
    for (let i = 0; i < 40; i++) {
      const c = quickCharacter(
        'p',
        EXAMPLES,
        { class: 'wizard', ancestry: 'gnome', community: 'loreborne' },
        seeded(i + 1000),
      )
      expect([c.class, c.ancestry, c.community]).toEqual(['wizard', 'gnome', 'loreborne'])
      expect(find.subclass(c.subclass)?.class).toBe('wizard')
    }
  })

  test('an unknown pin is rolled instead', () => {
    const c = quickCharacter('u', EXAMPLES, { class: 'nope' }, seeded(7))
    expect(find.class(c.class)).toBeDefined()
  })

  test('works with no examples', () => {
    expect(finished(quickCharacter('e', [], {}, seeded(3)))).toBe(true)
  })
})

describe('ready-made characters', () => {
  test('each is a finished character with real SRD choices', () => {
    for (const r of READY_MADE) {
      const c = readyMade('r', r)
      expect(finished(c)).toBe(true)
      const sub = find.subclass(c.subclass)
      expect(sub?.class).toBe(c.class as string)
      const domains = find.class(c.class)?.domains as string[]
      for (const k of c.cards) expect(domains).toContain(find.card(k)?.domain as string)
      for (const w of [c.primary, c.secondary].filter(Boolean)) expect(find.weapon(w)?.tier).toBe(1)
      expect(find.armor(c.armor)?.tier).toBe(1)
      expect(derive(c).hp?.value).toBeGreaterThan(0)
    }
  })

  test('each copy is a new character', () => {
    const r = READY_MADE[0]
    if (!r) throw new Error('no ready-made characters')
    expect(readyMade('a', r).id).toBe('a')
    expect(readyMade('b', r).id).toBe('b')
  })
})
