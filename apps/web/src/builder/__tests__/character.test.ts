import { describe, expect, test } from 'bun:test'
import {
  type Character,
  clampPlay,
  derive,
  item,
  type LevelUp,
  newCharacter,
  progress,
  setClass,
  setSubclass,
  setTrait,
  startCards,
  stepsDone,
  TRAIT_POOL,
  toggleCard,
  UNARMED,
  UNARMORED,
  upgrade
} from '../character'
import { classItems, DOMAIN_CARDS, find, WEAPONS } from '../data'
import { setPrimary } from '../hands'
import {
  advancementOptions,
  applyLevelUp,
  cardPool,
  emptyLevelUp,
  levelUpProblems,
  lockedTraits,
  undoLevel
} from '../leveling'
import { addFlat, damageFormula, damageRoll, explain, gearMods } from '../stats'
import { suggestTraits, traitsLeft } from '../traitSpread'
import { setTransformation } from '../transform'

const build = (patch: Partial<Character>): Character => ({ ...newCharacter('t'), ...patch })

describe('traits', () => {
  test('a value from the pool is assigned, and a second click clears it', () => {
    let c = setTrait(newCharacter('t'), 'agility', 2)
    expect(c.traits.agility).toBe(2)
    expect(traitsLeft(c)).toEqual([1, 1, 0, 0, -1])
    c = setTrait(c, 'agility', 2)
    expect(c.traits.agility).toBeNull()
  })

  test('taking a value another trait holds swaps the two', () => {
    let c = setTrait(newCharacter('t'), 'agility', 2)
    c = setTrait(c, 'strength', -1)
    c = setTrait(c, 'strength', 2)
    expect(c.traits).toMatchObject({ strength: 2, agility: -1 })
  })

  test('a value the pool has twice can be held by two traits', () => {
    let c = setTrait(newCharacter('t'), 'agility', 1)
    c = setTrait(c, 'strength', 1)
    c = setTrait(c, 'finesse', 1)
    expect(Object.values(c.traits).filter(v => v === 1)).toHaveLength(2)
    expect(c.traits.finesse).toBe(1)
  })
})

describe('choices', () => {
  test('a new class clears the subclass and cards of the old one', () => {
    const c = setClass(build({ class: 'bard', subclass: 'troubadour', cards: ['a', 'b'] }), 'rogue')
    expect(c).toMatchObject({ class: 'rogue', subclass: null, cards: [] })
  })

  test('Combat Training ignores burden and adds the level to physical damage (SRD p.28)', () => {
    const c = setPrimary(build({ class: 'warrior', secondary: 'small-dagger' }), 'longsword')
    expect(c.secondary).toBe('small-dagger')
    const d = derive(c)
    const plain = derive(build({ class: 'guardian', primary: 'longsword' })).primary?.damage ?? ''
    expect(d.primary?.damage).toBe(addFlat(plain, 1))
    expect(d.secondary?.slug).toBe('small-dagger')
    // Another class with both hands full holds nothing beside it, however it was saved.
    expect(derive({ ...c, class: 'guardian' }).secondary).toBeUndefined()
    // A weapon that deals either type keeps its magic damage apart, without the level.
    const either = WEAPONS.find(w => w.damage.type === 'physical or magic')
    const both = derive(build({ class: 'warrior', primary: either?.slug ?? '' })).primary
    expect(both?.damage).toBe(addFlat(both?.magic ?? '', 1))
    const magic = WEAPONS.find(w => w.damage.type === 'magic' && w.slot === 'primary')
    const staff = { class: 'warrior', primary: magic?.slug ?? '' }
    expect(derive(build(staff)).primary?.damage).toBe(
      derive(build({ ...staff, class: 'wizard' })).primary?.damage
    )
  })

  test('a two-handed primary drops the secondary', () => {
    const c = setPrimary(build({ secondary: 'small-dagger' }), 'katana')
    expect(c.secondary).toBeNull()
    expect(setPrimary(build({ secondary: 'small-dagger' }), 'dagger').secondary).toBe(
      'small-dagger'
    )
  })

  test('a third card replaces the oldest', () => {
    let c = newCharacter('t')
    for (const s of ['a', 'b', 'c']) c = toggleCard(c, s)
    expect(c.cards).toEqual(['b', 'c'])
    expect(toggleCard(c, 'b').cards).toEqual(['c'])
  })

  test('every class has two class items', () => {
    for (const slug of ['assassin', 'druid', 'warlock', 'wizard'])
      expect(classItems(find.class(slug))).toHaveLength(2)
  })
})

describe('derive', () => {
  test('gear features are read for their flat bonuses', () => {
    expect(gearMods({ name: 'Barrier', text: '+2 to Armor Score; −1 to Evasion' })).toEqual([
      { target: 'armor', value: 2, label: 'Barrier' },
      { target: 'evasion', value: -1, label: 'Barrier' }
    ])
    expect(gearMods({ name: 'Paired', text: '+2 to primary weapon damage to targets' })).toEqual([])
  })

  test('Proficiency multiplies the dice, not the flat bonus', () => {
    expect(damageRoll('d8+1', 1)).toBe('1d8+1')
    expect(damageRoll('d8+d6', 2)).toBe('2d8+2d6')
  })

  test('a damage says how it is worked out', () => {
    expect(damageFormula('2d8')).toBe('Proficiency × d8')
    expect(damageFormula('10d8−1')).toBe('Proficiency × d8 − 1')
    expect(damageFormula('2d8+2d6+3')).toBe('Proficiency × (d8 + d6) + 3')
  })

  test('a rogue in gambeson with the Simiah second feature', () => {
    const d = derive(
      build({ class: 'rogue', ancestry: 'elf', ancestry2: 'simiah', armor: 'gambeson-armor' })
    )
    expect(d.evasion?.value).toBe(14)
    expect(explain(d.evasion ?? { value: 0, parts: [] })).toBe('12 Rogue, +1 Nimble, +1 Flexible')
    expect(d.ancestryName).toBe('Elf / Simiah')
    expect(d.ancestryFeatures.map(f => f.name)).toEqual(['Quick Reactions', 'Nimble'])
    expect([d.major.value, d.severe.value, d.armorScore.value]).toEqual([6, 12, 3])
    expect([d.hp?.value, d.stress.value]).toEqual([6, 6])
  })

  test('the first feature of a Mixed Ancestry does not bring the second one’s bonus', () => {
    const d = derive(build({ class: 'rogue', ancestry: 'simiah', ancestry2: 'elf' }))
    expect(d.evasion?.value).toBe(12)
  })

  test('unarmored thresholds are level and twice level', () => {
    const d = derive(build({ class: 'bard', armor: UNARMORED }))
    expect([d.major.value, d.severe.value, d.armorScore.value]).toEqual([1, 2, 0])
  })

  test('subclass, ancestry and shield bonuses stack', () => {
    const d = derive(
      build({
        class: 'guardian',
        subclass: 'stalwart',
        ancestry: 'earthkin',
        armor: 'chainmail-armor',
        primary: 'broadsword',
        secondary: 'tower-shield'
      })
    )
    // Chainmail 7/15 +1 level +1 Unwavering +1 Stoneskin; score 4 +1 Stoneskin +2 Barrier
    expect([d.major.value, d.severe.value, d.armorScore.value]).toEqual([10, 18, 7])
    // Guardian 9, −1 Heavy, −1 Barrier
    expect(d.evasion?.value).toBe(7)
  })

  test('extra slots: Giant, Human, Vengeance, School of War', () => {
    expect(
      derive(build({ class: 'wizard', subclass: 'school-of-war', ancestry: 'giant' })).hp?.value
    ).toBe(7)
    expect(
      derive(build({ class: 'guardian', subclass: 'vengeance', ancestry: 'human' })).stress.value
    ).toBe(8)
  })

  test('a Brawler with no weapon strikes barehanded', () => {
    const d = derive(build({ class: 'brawler', primary: UNARMED }))
    expect(d.primary).toMatchObject({ name: 'Brawler’s Strike', damage: '1d8+1d6' })
    expect(d.evasion?.value).toBe(11)
  })

  test('armor that lowers a trait shows on the trait', () => {
    const c = setTrait(build({ armor: 'scale-mail-armor' }), 'finesse', 2)
    expect(derive(c).traits.finesse?.value).toBe(1)
  })
})

describe('progress', () => {
  test('a new character has no step done, and story is never required', () => {
    const c = newCharacter('t')
    expect(stepsDone(c)).toBe(0)
    expect(Object.values(progress(c)).some(Boolean)).toBe(false)
  })

  test('marks never exceed the slots a rebuilt character has', () => {
    const c = build({ class: 'bard' })
    const marked = { ...c, play: { ...c.play, hp: 9, stress: 9, armor: 4 } }
    expect(clampPlay(marked).play).toMatchObject({ hp: 5, stress: 6, armor: 0 })
  })
})

const hero = (): Character =>
  build({
    class: 'guardian',
    subclass: 'stalwart',
    ancestry: 'giant',
    armor: 'chainmail-armor',
    traits: { agility: 1, strength: 2, finesse: -1, instinct: 0, presence: 1, knowledge: 0 },
    experiences: ['Bodyguard', 'Hold the Line'],
    cards: ['bare-bones', 'whirlwind']
  })
const level2: LevelUp = {
  experience: 'Siege Veteran',
  advancements: [
    { kind: 'traits', tier: 2, traits: ['strength', 'agility'] },
    { kind: 'hp', tier: 2 }
  ],
  card: 'forceful-push'
}

describe('levelling up', () => {
  test('a draft lists what it still needs, in order', () => {
    expect(levelUpProblems(hero(), emptyLevelUp())).toEqual([
      'Name your new Experience',
      'Choose two advancements',
      'Pick this level’s domain card'
    ])
    expect(levelUpProblems(hero(), level2)).toEqual([])
    expect(applyLevelUp(hero(), emptyLevelUp()).levels).toHaveLength(0)
  })

  test('level 2: achievement, advancements, thresholds and a card', () => {
    const before = derive(hero())
    const d = derive(applyLevelUp(hero(), level2))
    expect([d.level, d.tier, d.proficiency]).toEqual([2, 2, 2])
    expect(d.major.value).toBe(before.major.value + 1)
    expect(d.severe.value).toBe(before.severe.value + 1)
    expect(d.hp?.value).toBe((before.hp?.value ?? 0) + 1)
    expect(d.traits.strength?.value).toBe(3)
    expect(d.markedTraits).toEqual(['strength', 'agility'])
    expect(d.experiences.map(e => e.name)).toContain('Siege Veteran')
    expect(d.loadout.map(k => k.slug)).toContain('forceful-push')
  })

  test('raised traits stay locked until the next tier', () => {
    const c = applyLevelUp(hero(), level2)
    expect(lockedTraits(c, emptyLevelUp())).toEqual(['strength', 'agility'])
    const l4 = {
      ...c,
      levels: [...c.levels, { advancements: [], card: null }, { advancements: [], card: null }]
    }
    // gaining level 5 enters tier 3, which clears the marks
    expect(lockedTraits(l4, emptyLevelUp())).toEqual([])
  })

  test('slots run out per tier, and tier 3 options open at level 5', () => {
    const c = applyLevelUp(hero(), level2)
    const at3 = advancementOptions(c, emptyLevelUp())
    expect(at3.every(o => o.tier === 2)).toBe(true)
    expect(at3.find(o => o.kind === 'hp')).toMatchObject({ used: 1, slots: 2 })
    expect(at3.some(o => o.kind === 'proficiency')).toBe(false)
    const l4 = {
      ...c,
      levels: [...c.levels, { advancements: [], card: null }, { advancements: [], card: null }]
    }
    const at5 = advancementOptions(l4, emptyLevelUp())
    expect(at5.filter(o => o.kind === 'proficiency').map(o => o.tier)).toEqual([3])
    const one: LevelUp = { advancements: [{ kind: 'hp', tier: 3 }], card: null }
    expect(advancementOptions(l4, one).find(o => o.kind === 'proficiency')?.blocked).toBe(
      'Needs both picks'
    )
  })

  test('the card pool is the class’s domains at the new level or lower, minus cards held', () => {
    const pool = cardPool(hero(), emptyLevelUp())
    expect(pool.every(k => ['valor', 'blade'].includes(k.domain) && k.level <= 2)).toBe(true)
    expect(pool.some(k => k.slug === 'bare-bones')).toBe(false)
  })

  test('a subclass upgrade adds the next card, and a level can be undone', () => {
    const c = applyLevelUp(hero(), level2)
    const l4 = {
      ...c,
      levels: [...c.levels, { advancements: [], card: null }, { advancements: [], card: null }]
    }
    const l5 = applyLevelUp(l4, {
      experience: 'Shield Wall',
      advancements: [
        { kind: 'subclass', tier: 3 },
        { kind: 'evasion', tier: 3 }
      ],
      card: 'armorer'
    })
    const d = derive(l5)
    expect(d.subclassCards.map(s => s.stage)).toEqual(['Foundation', 'Specialization'])
    expect([d.level, d.proficiency]).toEqual([5, 3])
    expect(d.markedTraits).toEqual([])
    expect(derive(undoLevel(l5)).level).toBe(4)
  })

  test('Bare Bones thresholds follow the tier', () => {
    const c = { ...applyLevelUp(hero(), level2), armor: UNARMORED }
    // tier 2: 11/24 base, +2 level, +1 Unwavering
    expect([derive(c).major.value, derive(c).severe.value]).toEqual([14, 27])
  })
})

describe('gear wording and draft checks', () => {
  test('gear wording: Severe-only, bare "+1 Evasion" and all-traits features are applied', () => {
    expect(
      gearMods({ name: 'Brave', text: '−1 to Evasion; +3 to Severe damage threshold' })
    ).toEqual([
      { target: 'evasion', value: -1, label: 'Brave' },
      { target: 'severe', value: 3, label: 'Brave' }
    ])
    expect(
      gearMods({ name: 'Flexible', text: '+1 Evasion; you can walk on walls.' })[0]?.target
    ).toBe('evasion')
    expect(
      gearMods({ name: 'Difficult', text: '−1 to all character traits and Evasion' })
    ).toHaveLength(7)
    expect(gearMods({ name: 'Protective', text: '+1 to your Armor Score' })[0]?.target).toBe(
      'armor'
    )
    expect(
      gearMods({ name: 'x', text: 'You gain a −1 penalty to attack rolls for each step.' })
    ).toEqual([])
  })

  test('a draft cannot name one card twice, or hang a card on another advancement', () => {
    const c = applyLevelUp(hero(), level2)
    const pool = cardPool(c, emptyLevelUp()).map(k => k.slug)
    const twice: LevelUp = {
      advancements: [
        { kind: 'card', tier: 2, card: pool[0] },
        { kind: 'hp', tier: 2 }
      ],
      card: pool[0] ?? null
    }
    expect(levelUpProblems(c, twice)).toContain('The same domain card is chosen twice')
    const smuggled: LevelUp = {
      advancements: [
        { kind: 'hp', tier: 2, card: 'adjust-reality' },
        { kind: 'stress', tier: 2 }
      ],
      card: pool[0] ?? null
    }
    expect(levelUpProblems(c, smuggled)).toContain('An advancement is not open at this level')
  })
})

const level1 = (domain: string) =>
  DOMAIN_CARDS.find(k => k.domain === domain && k.level === 1)?.slug ?? ''

describe('changing class', () => {
  test('a card stays when the new class shares its domain', () => {
    const bard = build({ class: 'bard', cards: [level1('grace'), level1('codex')] })
    expect(setClass(bard, 'rogue').cards).toEqual([level1('grace')])
    expect(setClass(bard, 'warrior').cards).toEqual([])
  })

  test('the same class changes nothing', () => {
    const bard = build({ class: 'bard', subclass: 'troubadour' })
    expect(setClass(bard, 'bard')).toBe(bard)
  })

  test('what belonged to the old class goes with it', () => {
    const c = build({ class: 'brawler', primary: UNARMED, classItem: 1 })
    const next = setClass({ ...c, play: { ...c.play, vault: ['x'] } }, 'bard')
    expect(next.primary).toBeNull()
    expect(next.classItem).toBeNull()
    expect(next.subclass).toBeNull()
    expect(next.levels).toEqual([])
    expect(next.play.vault).toEqual([])
  })
})

describe('suggested traits', () => {
  const sorted = (c: Character) => Object.values(suggestTraits(c).traits).sort((a, b) => b - a)

  test('every spread uses the whole pool once', () => {
    const pool = [...TRAIT_POOL].sort((a, b) => b - a)
    expect(sorted(newCharacter('t'))).toEqual(pool)
    expect(sorted(build({ class: 'witch', primary: WEAPONS[0]?.slug ?? null }))).toEqual(pool)
  })

  test('a blank character has nothing to go on', () => {
    expect(suggestTraits(newCharacter('t')).fromBuild).toBe(false)
    expect(suggestTraits(build({ class: 'bard' })).fromBuild).toBe(true)
  })

  test('the Spellcast trait gets the +2', () => {
    const s = suggestTraits(build({ class: 'wizard' }))
    expect(s.traits.knowledge).toBe(2)
    expect(s.reasons.knowledge).toEqual(['Spellcast'])
  })

  test('subclasses that cast differently split it until one is chosen', () => {
    const open = suggestTraits(build({ class: 'witch' }))
    expect(open.reasons.instinct).toEqual(['Spellcast (Moon)'])
    expect(open.reasons.knowledge).toEqual(['Spellcast (Hedge)'])
    const moon = suggestTraits(build({ class: 'witch', subclass: 'moon' }))
    expect(moon.traits.instinct).toBe(2)
    expect(moon.reasons.knowledge).toEqual([])
  })

  test('the primary weapon outranks the secondary', () => {
    const primary = WEAPONS.find(w => w.slot === 'primary' && w.trait === 'strength')
    const secondary = WEAPONS.find(w => w.slot === 'secondary' && w.trait === 'agility')
    if (!primary || !secondary) throw new Error('weapons missing')
    const s = suggestTraits(build({ primary: primary.slug, secondary: secondary.slug }))
    expect(s.traits.strength).toBe(2)
    expect(s.traits.agility).toBe(1)
    expect(s.reasons.strength).toEqual([primary.name])
  })

  test('a feature named for something else adds no trait', () => {
    expect(suggestTraits(build({ class: 'warlock' })).reasons.strength).toEqual([])
  })
})

describe('transformations', () => {
  test('a new character has none, and an older save gains the empty field', () => {
    expect(newCharacter('t').transformation).toBeNull()
    const old = { ...newCharacter('t') } as Partial<Character>
    delete old.transformation
    expect(upgrade(old as Character).transformation).toBeNull()
  })

  test('the sheet holds the card taken, with its SRD page', () => {
    const d = derive(build({ transformation: 'vampire' }))
    expect(d.transformation?.name).toBe('Vampire')
    expect(d.transformation?.features.map(f => f.name)).toEqual(['Fangs', 'Feed'])
    expect(d.transformation?.source.page).toBe(45)
  })

  test('it sits outside the loadout of five', () => {
    const d = derive(build({ transformation: 'werewolf' }))
    expect(d.loadout).toEqual([])
  })

  test('a new transformation clears what the old one held', () => {
    let c = build({ transformation: 'vampire', transformationAnswers: ['Mira'] })
    c = { ...c, play: { ...c.play, feed: 4 } }
    c = setTransformation(c, 'ghost')
    expect(c.transformationAnswers).toEqual([])
    expect(c.play.feed).toBe(0)
  })

  test('Feed holds at most six tokens', () => {
    const c = build({ transformation: 'vampire' })
    expect(clampPlay({ ...c, play: { ...c.play, feed: 9 } }).play.feed).toBe(6)
  })

  test('Reanimated starts the loadout at one card; the rest go to the vault', () => {
    const cards = DOMAIN_CARDS.filter(k => k.domain === 'midnight' && k.level === 1)
      .slice(0, 2)
      .map(k => k.slug)
    const c = clampPlay(setTransformation(build({ class: 'rogue', cards }), 'reanimated'))
    expect(c.play.loadoutMax).toBe(1)
    const d = derive(c)
    expect(d.loadoutMax).toBe(1)
    expect(d.loadout.length).toBe(1)
    expect(d.vault.length).toBe(1)
    expect(derive(setTransformation(c, null)).loadoutMax).toBe(5)
  })

  test('a Shapeshifter keeps one ancestry feature, and only its bonus counts', () => {
    const base = build({ class: 'rogue', ancestry: 'simiah' })
    const nimbleFirst = derive(base).ancestryFeatures.map(f => f.name)
    const c = setTransformation(base, 'shapeshifter')
    const nimble = nimbleFirst.indexOf('Nimble')
    const kept = derive({ ...c, skinDeep: nimble })
    expect(kept.ancestryFeatures.map(f => f.name)).toEqual(['Nimble'])
    expect(kept.skinDeepAside?.index).toBe(1 - nimble)
    const without = derive({ ...c, skinDeep: 1 - nimble })
    expect((kept.evasion?.value ?? 0) - (without.evasion?.value ?? 0)).toBe(1)
  })

  test('a Demigod adds 1 to trait rolls and to damage, not to Evasion', () => {
    const base = build({
      class: 'rogue',
      primary: 'dagger',
      traits: { ...build({}).traits, agility: 2 }
    })
    const plain = derive(base)
    const god = derive({ ...base, transformation: 'demigod' })
    expect(god.traits.agility?.value).toBe(3)
    expect(god.evasion?.value).toBe(plain.evasion?.value)
    expect(god.primary?.damage).toBe(addFlat(plain.primary?.damage ?? '', 1))
  })

  test('a flat bonus joins the one the dice already have', () => {
    expect(addFlat('d8+1', 1)).toBe('d8+2')
    expect(addFlat('2d10', 1)).toBe('2d10+1')
    expect(addFlat('d6−1', 1)).toBe('d6')
    expect(addFlat('d8+d6', 1)).toBe('d8+d6+1')
  })
})

describe('custom items', () => {
  test('an item is trimmed and counts a whole number from 1 to 999', () => {
    expect(item('  Rope ', ' 50 feet ', 2.6)).toEqual({ name: 'Rope', note: '50 feet', qty: 3 })
    expect(item('Rope', '', 0).qty).toBe(1)
    expect(item('Rope', '', 5000).qty).toBe(999)
    expect(item('Rope', '', Number.NaN).qty).toBe(1)
  })

  test('an older save keeps its plain item names as items of one', () => {
    const old = newCharacter('t')
    const saved = {
      ...old,
      play: { ...old.play, inventory: ['Rope', '', { name: 'Torch', qty: 4 }] }
    }
    expect(upgrade(saved as unknown as Character).play.inventory).toEqual([
      { name: 'Rope', note: '', qty: 1 },
      { name: 'Torch', note: '', qty: 4 }
    ])
  })
})

describe('Prepared (School of Knowledge)', () => {
  const wizard = (subclass: string) => setSubclass(setClass(newCharacter('p'), 'wizard'), subclass)
  test('takes a third level 1 card, and the build needs it', () => {
    let c = wizard('school-of-knowledge')
    expect(startCards(c)).toBe(3)
    for (const k of ['book-of-illiat', 'mending-touch', 'book-of-tyfar']) c = toggleCard(c, k)
    expect(c.cards).toEqual(['book-of-illiat', 'mending-touch', 'book-of-tyfar'])
    expect(progress(c).cards).toBe(true)
    // A fourth replaces the earliest.
    c = toggleCard(c, 'book-of-ava')
    expect(c.cards).toEqual(['mending-touch', 'book-of-tyfar', 'book-of-ava'])
    expect(progress(toggleCard(c, 'book-of-ava')).cards).toBe(false)
  })
  test('another subclass keeps the two newest', () => {
    let c = wizard('school-of-knowledge')
    for (const k of ['book-of-illiat', 'mending-touch', 'book-of-tyfar']) c = toggleCard(c, k)
    c = { ...c, play: { ...c.play, vault: ['book-of-illiat'] } }
    const war = setSubclass(c, 'school-of-war')
    expect(startCards(war)).toBe(2)
    expect(war.cards).toEqual(['mending-touch', 'book-of-tyfar'])
    expect(war.play.vault).toEqual([])
    expect(progress(war).cards).toBe(true)
  })
})

describe('Combo Die (Brawler)', () => {
  test('only a Brawler can take it, once per tier list, a step at a time', () => {
    const brawler = { ...setClass(newCharacter('b'), 'brawler'), subclass: 'juggernaut' }
    expect(derive(brawler).comboDie).toBe('d4')
    const combo = { kind: 'combo' as const, tier: 2 }
    const evasion = { kind: 'evasion' as const, tier: 2 }
    expect(advancementOptions(brawler, emptyLevelUp()).some(o => o.kind === 'combo')).toBe(true)
    const wizard = setClass(newCharacter('w'), 'wizard')
    expect(advancementOptions(wizard, emptyLevelUp()).some(o => o.kind === 'combo')).toBe(false)
    expect(
      levelUpProblems(wizard, { advancements: [combo, evasion], card: null, experience: 'x' })
    ).toContain('An advancement is not open at this level')
    const leveled = {
      ...brawler,
      levels: [{ experience: 'x', advancements: [combo, evasion], card: null }]
    }
    expect(derive(leveled).comboDie).toBe('d6')
    expect(advancementOptions(leveled, emptyLevelUp()).find(o => o.kind === 'combo')?.blocked).toBe(
      'No slots left'
    )
  })
})

describe('scars and Shadow-Touched', () => {
  const grimdark = (on: string[]) => ({
    id: 'g',
    table: null,
    name: 'Umbra',
    rules: { on, homebrew: [] }
  })
  const base = newCharacter('t')
  const scarred = (n: number, extra: Partial<Character['play']> = {}) => ({
    ...base.play,
    scars: Array.from({ length: n }, () => ''),
    ...extra
  })

  test('each scar crosses out a Hope slot, and Hope above it is cleared', () => {
    const c = build({ play: scarred(2, { hope: 6 }) })
    expect(derive(c).hopeMax).toBe(4)
    expect(derive(c).scarred).toBe(2)
    expect(clampPlay(c).play.hope).toBe(4)
  })

  test('Shadow-Touched adds the scars to damage, only with the rule on and the switch set', () => {
    const play = scarred(2, { rules: { shadow: 1 } })
    const dmg = (c: Character) => derive(c).primary?.damage
    const plain = dmg(build({ class: 'guardian', primary: 'broadsword' }))
    expect(dmg(build({ class: 'guardian', primary: 'broadsword', play }))).toBe(plain)
    const on = build({
      class: 'guardian',
      primary: 'broadsword',
      play,
      campaign: grimdark(['grimdark.shadow-pcs'])
    })
    expect(dmg(on)).toBe(addFlat(plain ?? '', 2))
    expect(derive(on).shadowBonus).toBe(2)
  })

  test('an older save gains empty scars and rules', () => {
    const { scars: _, rules: __, ...old } = base.play
    const c = upgrade({ ...base, play: old as Character['play'] })
    expect(c.play.scars).toEqual([])
    expect(c.play.rules).toEqual({})
    expect(c.campaign).toBeNull()
  })
})

describe('what the character carries', () => {
  const item = (name: string, note = '') => ({ name, note, qty: 1 })
  const carrying = (...inventory: ReturnType<typeof item>[]) =>
    derive({
      ...newCharacter('t'),
      traits: { agility: 2, strength: 1, finesse: 1, instinct: 0, presence: 0, knowledge: -1 },
      play: { ...newCharacter('t').play, inventory }
    }).traits

  test('a trait relic adds +1, and only one relic counts (SRD p.76)', () => {
    const t = carrying(item('Bolster Relic'), item('Enlighten Relic'))
    expect(t.strength?.value).toBe(2)
    expect(t.knowledge?.value).toBe(-1)
  })

  test('a homebrew item whose note is a lasting trait bonus counts', () => {
    const t = carrying(
      item('Principia Coleoptera', 'You gain a +1 bonus to your Knowledge.'),
      item('Lantern', 'You gain a +1 bonus to your Agility until your next rest.')
    )
    expect(t.knowledge?.value).toBe(0)
    expect(t.knowledge?.parts).toContainEqual({ label: 'Principia Coleoptera', value: 1 })
    expect(t.agility?.value).toBe(2)
  })
})
