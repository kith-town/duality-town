import { describe, expect, test } from 'bun:test'
import { derive } from '../character'
import { DemiplaneError, fromDemiplane, likeness, type PdfFields } from '../demiplane'
import { characterSchema } from '../schema'

/**
 * Form fields shaped as Demiplane's "Export to PDF" writes them (field names
 * from a real export; the character is made up). Unticked boxes are false.
 */
function wizard(over: PdfFields = {}): PdfFields {
  return {
    name: 'Quill',
    pronouns: 'They/Them ',
    heritage: 'Wanderborne Simiah',
    class: 'Wizard - School of Knowledge',
    level: '4',
    evasion: '13',
    armor: '3',
    agility: '2',
    agility_marked: true,
    strength: '-1',
    finesse: '1',
    instinct: '0',
    presence: '0',
    knowledge: '3',
    knowledge_marked: true,
    majorDamage: '10',
    severeDamage: '17',
    hp_max: '5',
    stress_max: '8',
    'stress.0': true,
    'stress.1': true,
    'hope.0': true,
    'hope.1': true,
    'hp.0': false,
    'proficiency.0': true,
    'proficiency.1': true,
    hope_feature: 'Not This Time: Spend 3 Hope…',
    'experience_name.0': 'Bookbinder',
    'experience_name.1': 'Street Smarts',
    'experience_name.2': 'Night Owl',
    'experience_bonus.0': '3',
    'experience_bonus.1': '2',
    'experience_bonus.2': '3',
    'gold_handful.0': true,
    'gold_handful.1': true,
    primary_weapon_name: 'Greatstaff',
    secondary_weapon_name: '',
    armor_name: 'Leather Armor',
    inventory: 'a book youre trying to translate, Minor Health Potion, Wand, Nomadic Pack, ',
    'inventory_weapon_name.0': 'Wand',
    'inventory_weapon_trait.0': 'Knowledge Far',
    'inventory_weapon_damage.0': '1d6+1 Magical',
    'inventory_weapon_damage.1': '-',
    ancestry_name: 'Simiah',
    ancestry_feature_1: 'Natural Climber: You have advantage…',
    ancestry_feature_2: 'Nimble: Gain a permanent +1 bonus…',
    community_name: 'Wanderborne',
    subclass_name_1: 'School of Knowledge',
    subclass_class_1: 'Wizard',
    subclass_foundation_1: true,
    subclass_specialization_1: false,
    subclass_mastery_1: false,
    'domain_card_name.0.0': 'Mending Touch',
    'domain_card_name.0.1': 'Book of Norai',
    'domain_card_name.1.0': 'Book of Tyfar',
    'domain_card_name.1.1': 'Book of Exota',
    'domain_card_name.2.0': 'Book of Ava',
    'domain_card_name.3.0': 'Book of Sitil',
    'domain_card_name.4.0': 'Healing Hands',
    'domain_card_archived.0.0': false,
    'domain_card_archived.0.1': true,
    'domain_card_archived.1.0': true,
    'domain_card_archived.1.1': true,
    'domain_card_archived.2.0': true,
    'domain_card_archived.3.0': true,
    'domain_card_archived.4.0': false,
    details_eyes: 'Ink-stained',
    background_q_1:
      'What responsibilities did your community once count on you for? How did you let them down?',
    background_a_1: 'Keeping the maps. I lost them.',
    // After the class's three, Demiplane lists a campaign frame's questions.
    background_q_4: 'A question Demiplane asks that the SRD does not',
    background_a_4: 'An answer to it.',
    connection_q_1: 'What favor have I asked of you that youre not sure you can fulfill?',
    connection_a_1: 'Carry my books.',
    notes: '',
    ...over,
  }
}

describe('fromDemiplane', () => {
  test('rebuilds a level 4 character whose numbers match the sheet', () => {
    const { character: c, notes } = fromDemiplane(wizard(), 'new1')
    expect(characterSchema.safeParse(c).success).toBe(true)
    expect(c.id).toBe('new1')
    expect([c.name, c.pronouns, c.class, c.subclass, c.ancestry, c.community]).toEqual([
      'Quill',
      'They/Them',
      'wizard',
      'school-of-knowledge',
      'simiah',
      'wanderborne',
    ])
    expect([c.primary, c.secondary, c.armor, c.potion, c.classItem]).toEqual([
      'greatstaff',
      null,
      'leather-armor',
      'health',
      0,
    ])
    // The level 1 spread is the sheet's traits less the two marked ones.
    expect(c.traits).toEqual({
      agility: 1,
      strength: -1,
      finesse: 1,
      instinct: 0,
      presence: 0,
      knowledge: 2,
    })
    const d = derive(c)
    expect([d.level, d.evasion?.value, d.hp?.value, d.stress.value, d.proficiency]).toEqual([
      4, 13, 5, 8, 2,
    ])
    expect([d.major.value, d.severe.value]).toEqual([10, 17])
    expect(d.markedTraits.sort()).toEqual(['agility', 'knowledge'])
    expect(d.experiences.map((e) => [e.name, e.value])).toEqual([
      ['Bookbinder', 3],
      ['Street Smarts', 2],
      ['Night Owl', 3],
    ])
    expect(d.loadout.map((k) => k.name).sort()).toEqual(['Healing Hands', 'Mending Touch'])
    // All seven: two at level 1, Prepared's third, one a level and one advancement.
    expect(c.cards).toHaveLength(3)
    expect(d.loadout.length + d.vault.length).toBe(7)
    expect(c.play.inventory).toEqual([
      { name: 'Wand', note: 'Knowledge Far, 1d6+1 Magical', qty: 1 },
      { name: 'Nomadic Pack', note: '', qty: 1 },
    ])
    expect([c.play.stress, c.play.hope, c.play.gold.handfuls]).toEqual([2, 2, 2])
    expect(c.background[0]).toBe('Keeping the maps. I lost them.')
    expect(c.connections[0]).toBe('Carry my books.')
    // A question the SRD does not ask keeps its answer in the notes.
    expect(c.play.notes).toContain('Eyes like: Ink-stained')
    expect(c.play.notes).toContain('An answer to it.')
    expect(notes.some((n) => n.startsWith('Levels 2 to 4'))).toBe(true)
    expect(notes.some((n) => n.includes('Demiplane’s sheet showed'))).toBe(false)
  })

  test('a level 1 sheet comes across as built', () => {
    const { character: c, notes } = fromDemiplane(
      wizard({
        level: '1',
        evasion: '12',
        hp_max: '5',
        stress_max: '6',
        agility: '1',
        agility_marked: false,
        knowledge: '2',
        knowledge_marked: false,
        'proficiency.1': false,
        'experience_name.2': '',
        'experience_bonus.0': '2',
        'experience_bonus.2': '',
        'domain_card_name.0.1': '',
        'domain_card_name.1.1': '',
        'domain_card_name.2.0': 'Book of Illiat',
        'domain_card_name.3.0': '',
        'domain_card_name.4.0': '',
        majorDamage: '7',
        severeDamage: '14',
      }),
      'new2',
    )
    expect(c.levels).toEqual([])
    expect(c.cards.sort()).toEqual(['book-of-illiat', 'book-of-tyfar', 'mending-touch'])
    expect(c.experiences).toEqual(['Bookbinder', 'Street Smarts'])
    expect(notes).toEqual([])
  })

  test('a Mixed Ancestry is read from the features the sheet lists', () => {
    const { character: c } = fromDemiplane(
      wizard({
        ancestry_name: 'Dwarf / Elf',
        ancestry_feature_1: 'Thick Skin: When you take Minor damage…',
        ancestry_feature_2: 'Celestial Trance: During a rest…',
      }),
      'new3',
    )
    expect([c.ancestry, c.ancestry2]).toEqual(['dwarf', 'elf'])
  })

  test('what is not in the SRD is named and left out', () => {
    const { character: c, notes } = fromDemiplane(
      wizard({ primary_weapon_name: 'Moonblade of Ys', 'domain_card_name.4.0': 'Homebrew Hex' }),
      'new4',
    )
    expect(c.primary).toBeNull()
    expect(notes).toContain(
      'The primary weapon “Moonblade of Ys” is not in the SRD, so it was left out.',
    )
    expect(notes).toContain('The domain card “Homebrew Hex” is not in the SRD, so it was left out.')
  })

  test('a sheet that breaks the rules comes in as the closest legal build, with what changed', () => {
    // Evasion 19 is more than three levels can give; Knowledge 4 is one more than tier 2 allows.
    const { character: c, notes } = fromDemiplane(wizard({ evasion: '19', knowledge: '4' }), 'new5')
    expect(characterSchema.safeParse(c).success).toBe(true)
    const d = derive(c)
    expect(d.level).toBe(4)
    expect(d.traits.knowledge?.value).toBe(3)
    expect(notes.some((n) => n.includes('closest level 4 build'))).toBe(true)
    const knowledge = notes.find((n) =>
      n.startsWith('Knowledge is 3 here; Demiplane’s sheet showed 4.'),
    )
    // Each difference names the rule the sheet breaks, and what could have allowed it.
    expect(knowledge).toContain('a marked trait can’t rise again until the next tier')
    expect(knowledge).toContain('an Enlighten Relic (+1 Knowledge, SRD p.76)')
    expect(knowledge).toContain('the sheet shows none')
    const evasion = notes.find((n) =>
      n.startsWith('Evasion is 13 here; Demiplane’s sheet showed 19.'),
    )
    expect(evasion).toContain('two advancements (SRD p.54)')
    // The notes stay on the character for the builder, to delete one by one.
    expect(c.importNotes).toEqual(notes)
  })

  test('a relic the sheet carries counts, so the build fits the sheet exactly', () => {
    const { character: c, notes } = fromDemiplane(
      wizard({ knowledge: '4', inventory: 'Torch, Enlighten Relic' }),
      'new5b',
    )
    const d = derive(c)
    expect(d.traits.knowledge?.value).toBe(4)
    expect(d.traits.knowledge?.parts).toContainEqual({ label: 'Enlighten Relic', value: 1 })
    expect(notes.some((n) => n.includes('closest level'))).toBe(false)
    expect(notes.some((n) => n.startsWith('Knowledge is'))).toBe(false)
  })

  test('any other PDF is turned away', () => {
    expect(() => fromDemiplane({ title: 'Invoice' }, 'x')).toThrow(DemiplaneError)
  })
})

test('a Brawler fighting barehanded, with the Combo Die and the picks the sheet leaves out', () => {
  const { character: c, notes } = fromDemiplane(
    wizard({
      class: 'Brawler - Juggernaut',
      subclass_name_1: 'Juggernaut',
      subclass_class_1: 'Brawler',
      evasion: '12',
      hp_max: '7',
      stress_max: '7',
      agility: '1',
      agility_marked: false,
      strength: '2',
      finesse: '1',
      instinct: '1',
      presence: '0',
      knowledge: '0',
      knowledge_marked: false,
      primary_weapon_name: 'Brawler’s Strike',
      armor_name: '',
      'experience_bonus.0': '2',
      'experience_bonus.2': '2',
      'domain_card_name.0.0': 'Bare Bones',
      'domain_card_name.0.1': 'Untouchable',
      'domain_card_name.1.0': 'Deft Maneuvers',
      'domain_card_name.1.1': 'Body Basher',
      'domain_card_name.2.0': 'Bold Presence',
      'domain_card_name.3.0': '',
      'domain_card_name.4.0': '',
    }),
    'new6',
  )
  const d = derive(c)
  expect(c.primary).toBe('unarmed')
  // The sheet shows two picks fewer than level 4 has: they go to Hit Points and Stress, one
  // number off each, not to trait picks that would move four traits off the sheet.
  expect([d.level, d.evasion?.value, d.hp?.value, d.stress.value]).toEqual([4, 12, 8, 8])
  expect(Object.fromEntries(Object.entries(d.traits).map(([t, v]) => [t, v?.value]))).toEqual({
    agility: 1,
    strength: 2,
    finesse: 1,
    instinct: 1,
    presence: 0,
    knowledge: 0,
  })
  expect(
    notes.some((n) => n.startsWith('Hit Points are 8 here; Demiplane’s sheet showed 7.')),
  ).toBe(true)
  expect(d.comboDie).toBe('d6')
  expect(notes.some((n) => n.includes('Combo Die is a d6'))).toBe(true)
})

/**
 * What earlier imports needed fixing by hand, so the importer now does it:
 * each case is made up, shaped like a sheet that needed it.
 */
describe('what the importer fills in on its own', () => {
  test('SRD gear gets what it does as its note; other items keep an empty one', () => {
    const { character: c } = fromDemiplane(
      wizard({
        inventory: 'Lorekeeper, Dagger, Full Plate Armor, Mirror of Marigold, Lucky Pebble',
      }),
      'g1',
    )
    const notes = Object.fromEntries(c.play.inventory.map((x) => [x.name, x.note]))
    expect(notes.Lorekeeper).toContain('up to three hostile creatures')
    expect(notes.Dagger).toBe('Finesse Melee, d8+1 Physical, One-Handed')
    expect(notes['Full Plate Armor']).toBe(
      'Armor 4, Thresholds 8/17, Very Heavy: −2 to Evasion; −1 to Agility',
    )
    expect(notes['Mirror of Marigold']).toContain('negate that damage')
    expect(notes['Lucky Pebble']).toBe('')
  })

  test('a trait one over, with one homebrew item and no relic: the item gives the +1', () => {
    const { character: c, notes } = fromDemiplane(
      wizard({ knowledge: '4', inventory: 'Nomadic Pack, Principia Imaginaria' }),
      'g2',
    )
    const d = derive(c)
    expect(d.traits.knowledge?.value).toBe(4)
    expect(c.play.inventory.find((x) => x.name === 'Principia Imaginaria')?.note).toBe(
      'You gain a +1 bonus to your Knowledge.',
    )
    // Wanderborne's own Nomadic Pack is never the GM's item.
    expect(c.play.inventory.find((x) => x.name === 'Nomadic Pack')?.note).toBe('')
    expect(notes).toContain(
      'Knowledge +4 is Knowledge +3 from the build plus Principia Imaginaria in Inventory. It isn’t an SRD item, so its +1 is read as your GM’s own item from its note: delete the note if it gives no bonus.',
    )
    expect(notes.some((n) => n.includes('closest level'))).toBe(false)
  })

  test('with several homebrew items, the note names them and the closest build stays', () => {
    const { character: c, notes } = fromDemiplane(
      wizard({ knowledge: '4', inventory: 'Odd Bell, Odd Book' }),
      'g3',
    )
    expect(derive(c).traits.knowledge?.value).toBe(3)
    expect(c.play.inventory.filter((x) => x.name.startsWith('Odd')).map((x) => x.note)).toEqual([
      '',
      '',
    ])
    expect(notes).toContain(
      'Knowledge +4 fits the SRD’s level-up rules only with a lasting +1 from an item. If one of Odd Bell, Odd Book is your GM’s item that gives it, write “You gain a +1 bonus to your Knowledge.” in its note in Inventory.',
    )
  })

  test('a homebrew ancestry with SRD features comes in as the mixed ancestry they make', () => {
    const { character: c, notes } = fromDemiplane(
      wizard({
        ancestry_name: 'Mossback',
        ancestry_feature_1: 'Endurance: Gain an additional Hit Point slot…',
        ancestry_feature_2: 'Death Connection: While touching a corpse…',
      }),
      'g4',
    )
    expect([c.ancestry, c.ancestry2]).toEqual(['giant', 'fungril'])
    expect(notes).toContain(
      'Mossback isn’t in the SRD. Its features are Giant’s Endurance and Fungril’s Death Connection, so here Quill has a mixed ancestry of the two.',
    )
  })

  test('a starting card the sheet doesn’t show stays open, and the levels still fit exactly', () => {
    const { character: c, notes } = fromDemiplane(
      wizard({
        name: 'Ember',
        class: 'Sorcerer - Elemental Origin',
        subclass_name_1: 'Elemental Origin',
        subclass_class_1: 'Sorcerer',
        evasion: '12',
        hp_max: '7',
        stress_max: '7',
        majorDamage: '9',
        severeDamage: '15',
        agility: '2',
        agility_marked: false,
        strength: '-1',
        finesse: '1',
        instinct: '3',
        presence: '0',
        knowledge: '0',
        knowledge_marked: false,
        ancestry_name: 'Drakona',
        ancestry_feature_1: 'Scales: x',
        ancestry_feature_2: 'Elemental Breath: x',
        community_name: 'Orderborne',
        primary_weapon_name: 'Shortstaff',
        armor_name: 'Gambeson Armor',
        inventory: 'Minor Health Potion, A whispering orb',
        'inventory_weapon_name.0': '',
        'experience_bonus.0': '2',
        'experience_bonus.1': '3',
        'domain_card_name.0.0': 'Counterspell',
        'domain_card_name.0.1': 'Rain of Blades',
        'domain_card_name.1.0': 'Shadowbind',
        'domain_card_name.1.1': 'Cinder Grasp',
        'domain_card_name.2.0': 'Flight',
        'domain_card_name.3.0': '',
        'domain_card_name.4.0': '',
      }),
      'g5',
    )
    const d = derive(c)
    expect([d.level, d.evasion?.value, d.hp?.value, d.stress.value]).toEqual([4, 12, 7, 7])
    expect(c.cards).toEqual(['rain-of-blades'])
    // One of the level 2 cards is the extra card from a domain card advancement.
    const extra = c.levels.flatMap((l) => l.advancements.map((a) => a.card)).filter(Boolean)
    expect(extra).toHaveLength(1)
    expect(['cinder-grasp', 'shadowbind']).toContain(extra[0] as string)
    expect(notes).toContain(
      'The sheet shows only 1 level 1 card (Rain of Blades), and a Sorcerer starts with 2, so a starting card is likely in Demiplane’s vault. Pick it in Cards.',
    )
    expect(notes.some((n) => n.includes('closest level'))).toBe(false)
  })

  test('questions worded differently go to the class’s slots; a frame’s go to Notes', () => {
    const { character: c } = fromDemiplane(
      wizard({
        background_q_2:
          'You have spent years searching for an object of great significance. What is it and why does it matter?',
        background_a_2: 'A map of the stars.',
        background_q_3: 'Name the person you swore to beat.',
        background_a_3: 'My sister.',
        connection_q_1: 'Something I asked that you may not manage?',
        connection_a_1: 'Carry my books.',
      }),
      'g6',
    )
    expect(c.background).toEqual([
      'Keeping the maps. I lost them.',
      'A map of the stars.',
      'My sister.',
    ])
    expect(c.connections[0]).toBe('Carry my books.')
    expect(c.play.notes).toContain(
      'A question Demiplane asks that the SRD does not\nAn answer to it.',
    )
    expect(likeness('What organization hunts you?', 'Which organization hunts you now?')).toBe(
      2 / 3,
    )
  })

  test('a playtest subclass’s older numbers are named as such', () => {
    const { notes } = fromDemiplane(
      wizard({
        class: 'Brawler - Juggernaut',
        subclass_name_1: 'Juggernaut',
        subclass_class_1: 'Brawler',
        evasion: '12',
        hp_max: '8',
        stress_max: '8',
        agility: '1',
        agility_marked: false,
        strength: '2',
        finesse: '1',
        instinct: '1',
        presence: '0',
        knowledge: '0',
        knowledge_marked: false,
        primary_weapon_name: 'Brawler’s Strike',
        armor_name: '',
        majorDamage: '15',
        severeDamage: '28',
        'experience_bonus.0': '2',
        'experience_bonus.2': '2',
        'domain_card_name.0.0': 'Bare Bones',
        'domain_card_name.0.1': 'Untouchable',
        'domain_card_name.1.0': 'Deft Maneuvers',
        'domain_card_name.1.1': 'Body Basher',
        'domain_card_name.2.0': 'Bold Presence',
        'domain_card_name.3.0': '',
        'domain_card_name.4.0': '',
      }),
      'g7',
    )
    const severe = notes.find((n) => n.startsWith('Severe threshold is'))
    expect(severe).toContain('Rugged adds +3')
    expect(severe).toContain('older playtest version')
  })
})
