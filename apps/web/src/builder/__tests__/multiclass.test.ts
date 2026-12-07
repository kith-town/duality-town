import { describe, expect, test } from 'bun:test'
import { type Character, derive, type LevelUp, newCharacter, ownedCards } from '../character'
import {
  advancementOptions,
  applyLevelUp,
  cardPool,
  emptyLevelUp,
  exchangePool,
  levelUpProblems,
  undoLevel,
} from '../leveling'

const start = (): Character => ({
  ...newCharacter('t'),
  class: 'guardian',
  subclass: 'stalwart',
  ancestry: 'giant',
  armor: 'chainmail-armor',
  traits: { agility: 1, strength: 2, finesse: -1, instinct: 0, presence: 1, knowledge: 0 },
  experiences: ['Bodyguard', 'Hold the Line'],
  cards: ['bare-bones', 'whirlwind'],
})

/** Gain a level with the given advancements and the first card on offer. */
function gain(c: Character, advancements: LevelUp['advancements'], experience?: string): Character {
  const draft: LevelUp = { ...emptyLevelUp(), advancements, experience }
  const card = cardPool(c, draft)[0]?.slug ?? null
  const full = { ...draft, card }
  expect(levelUpProblems(c, full)).toEqual([])
  return applyLevelUp(c, full)
}

const level4 = () => {
  let c = gain(
    start(),
    [
      { kind: 'traits', tier: 2, traits: ['strength', 'agility'] },
      { kind: 'hp', tier: 2 },
    ],
    'Siege Veteran',
  )
  c = gain(c, [
    { kind: 'stress', tier: 2 },
    { kind: 'stress', tier: 2 },
  ])
  return gain(c, [
    { kind: 'hp', tier: 2 },
    { kind: 'evasion', tier: 2 },
  ])
}

const druid = { class: 'druid', domain: 'sage', subclass: 'warden-of-the-elements' }

describe('multiclassing', () => {
  test('opens at level 5, on the tier 3 list, for both picks', () => {
    const before = advancementOptions(start(), emptyLevelUp())
    expect(before.some((o) => o.kind === 'multiclass')).toBe(false)
    const o = advancementOptions(level4(), emptyLevelUp()).find((x) => x.kind === 'multiclass')
    expect(o).toMatchObject({ tier: 3, cost: 2, blocked: undefined })
  })

  test('needs a class that is not yours, one of its domains and one of its subclasses', () => {
    const c = level4()
    const draft = (multiclass: Record<string, string | null>): LevelUp => ({
      ...emptyLevelUp(),
      experience: 'Wild Heart',
      advancements: [{ kind: 'multiclass', tier: 3, multiclass: multiclass as never }],
      card: cardPool(c, emptyLevelUp())[0]?.slug ?? null,
    })
    expect(levelUpProblems(c, draft({ class: 'druid', domain: null, subclass: null }))).toContain(
      'Choose your multiclass: class, domain and subclass',
    )
    for (const bad of [
      { class: 'guardian', domain: 'valor', subclass: 'stalwart' },
      { class: 'druid', domain: 'codex', subclass: 'warden-of-the-elements' },
      { class: 'druid', domain: 'sage', subclass: 'stalwart' },
    ])
      expect(levelUpProblems(c, draft(bad))).toContain('The multiclass is not one you can take')
    expect(levelUpProblems(c, draft(druid))).toEqual([])
  })

  test('brings the class feature, the foundation card and the domain at half level', () => {
    const c = gain(level4(), [{ kind: 'multiclass', tier: 3, multiclass: druid }], 'Wild Heart')
    const d = derive(c)
    expect(d.multi?.cls.name).toBe('Druid')
    expect(d.multi?.subclass.slug).toBe('warden-of-the-elements')
    expect(d.canBeast).toBe(true)
    // Level 6 next: Sage cards up to level 3, Valor and Blade up to 6.
    const pool = cardPool(c, emptyLevelUp())
    const sage = pool.filter((k) => k.domain === 'sage')
    expect(sage.length).toBeGreaterThan(0)
    expect(Math.max(...sage.map((k) => k.level))).toBe(3)
    expect(pool.some((k) => k.domain === 'arcana')).toBe(false)
  })

  test('is taken once, and crosses out that tier’s subclass card', () => {
    const c = gain(level4(), [{ kind: 'multiclass', tier: 3, multiclass: druid }], 'Wild Heart')
    const options = advancementOptions(c, emptyLevelUp())
    expect(options.find((o) => o.kind === 'multiclass')?.blocked).toBe('No slots left')
    expect(options.find((o) => o.kind === 'subclass' && o.tier === 3)?.blocked).toBe(
      'Crossed out by multiclassing in this tier',
    )
  })

  test('a subclass card taken first crosses out that tier’s multiclass', () => {
    const c = gain(
      level4(),
      [
        { kind: 'subclass', tier: 3 },
        { kind: 'hp', tier: 3 },
      ],
      'Wild Heart',
    )
    expect(
      advancementOptions(c, emptyLevelUp()).find((o) => o.kind === 'multiclass')?.blocked,
    ).toBe('Crossed out by this tier’s subclass card')
  })
})

describe('exchanging a card at level up', () => {
  test('a held card can be given up for one of its level or lower', () => {
    const c = level4()
    const draft: LevelUp = {
      ...emptyLevelUp(),
      experience: 'Wild Heart',
      advancements: [
        { kind: 'hp', tier: 3 },
        { kind: 'evasion', tier: 3 },
      ],
    }
    const card = cardPool(c, draft)[0]?.slug ?? null
    const pool = exchangePool(c, { ...draft, card }, 'whirlwind')
    expect(pool.length).toBeGreaterThan(0)
    expect(pool.every((k) => k.level === 1 && k.slug !== card)).toBe(true)
    const incoming = pool[0]?.slug as string
    const full = { ...draft, card, exchange: { out: 'whirlwind', in: incoming } }
    expect(levelUpProblems(c, full)).toEqual([])
    const after = applyLevelUp({ ...c, play: { ...c.play, vault: ['whirlwind'] } }, full)
    const held = ownedCards(after, after.levels)
    expect(held).toContain(incoming)
    expect(held).not.toContain('whirlwind')
    expect(after.play.vault).toContain(incoming)
    const back = undoLevel(after)
    expect(ownedCards(back, back.levels)).toContain('whirlwind')
    expect(back.play.vault).toContain('whirlwind')
  })

  test('half an exchange, or one for a card not held, stops the level', () => {
    const c = level4()
    const base: LevelUp = {
      ...emptyLevelUp(),
      experience: 'Wild Heart',
      advancements: [
        { kind: 'hp', tier: 3 },
        { kind: 'evasion', tier: 3 },
      ],
      card: cardPool(c, emptyLevelUp())[0]?.slug ?? null,
    }
    expect(levelUpProblems(c, { ...base, exchange: { out: 'whirlwind', in: null } })).toEqual([
      'Finish the card exchange, or clear it',
    ])
    expect(
      levelUpProblems(c, { ...base, exchange: { out: 'book-of-ava', in: 'forceful-push' } }),
    ).toEqual(['The card exchange is not one you can make'])
  })
})

describe('cards that change the sheet when taken', () => {
  const withCard = (slug: string, cardChoices: Character['cardChoices']): Character => ({
    ...start(),
    cards: ['bare-bones', slug],
    cardChoices,
  })

  test('Vitality gives two lasting benefits and stays in the vault', () => {
    const plain = derive(start())
    const d = derive(withCard('vitality', { vitality: ['hp', 'thresholds'] }))
    expect(d.hp?.value).toBe((plain.hp?.value ?? 0) + 1)
    expect(d.major.value).toBe(plain.major.value + 2)
    expect(d.severe.value).toBe(plain.severe.value + 2)
    expect(d.stress.value).toBe(plain.stress.value)
    expect(d.vault.map((k) => k.slug)).toContain('vitality')
    expect(d.loadout.map((k) => k.slug)).not.toContain('vitality')
    expect(
      derive(withCard('vitality', { vitality: ['hp', 'stress', 'thresholds'] })).major.value,
    ).toBe(plain.major.value)
  })

  test('choices do nothing without the card', () => {
    const plain = derive(start())
    expect(derive({ ...start(), cardChoices: { vitality: ['hp', 'stress'] } }).hp?.value).toBe(
      plain.hp?.value,
    )
  })

  test('Master of the Craft raises two Experiences by 2, or one by 3', () => {
    const two = derive(withCard('master-of-the-craft', { craft: [0, 1] }))
    expect(two.experiences.map((e) => e.value)).toEqual([4, 4])
    const one = derive(withCard('master-of-the-craft', { craft: [1] }))
    expect(one.experiences.map((e) => e.value)).toEqual([2, 5])
  })
})
