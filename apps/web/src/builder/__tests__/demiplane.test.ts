import { describe, expect, test } from 'bun:test'
import { derive } from '../character'
import { DemiplaneError, fromDemiplane, type PdfFields } from '../demiplane'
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
    background_q_2: 'A question Demiplane asks that the SRD does not',
    background_a_2: 'An answer to it.',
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
    // Six of the seven cards have a place; Prepared's extra one is named, not dropped silently.
    expect(d.loadout.length + d.vault.length).toBe(6)
    expect(notes.some((n) => n.includes('Prepared'))).toBe(true)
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
        'domain_card_name.2.0': '',
        'domain_card_name.3.0': '',
        'domain_card_name.4.0': '',
        majorDamage: '7',
        severeDamage: '14',
      }),
      'new2',
    )
    expect(c.levels).toEqual([])
    expect(c.cards.sort()).toEqual(['book-of-tyfar', 'mending-touch'])
    expect(c.experiences).toEqual(['Bookbinder', 'Street Smarts'])
    expect(notes.filter((n) => !n.includes('Prepared'))).toEqual([])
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

  test('a sheet whose numbers do not add up imports the level 1 build and says so', () => {
    const { character: c, notes } = fromDemiplane(wizard({ evasion: '19' }), 'new5')
    expect(c.levels).toEqual([])
    expect(c.traits.knowledge).toBe(2)
    expect(notes.some((n) => n.includes('don’t add up to a level 4 Wizard'))).toBe(true)
    expect(notes.some((n) => n.startsWith('Not placed:'))).toBe(true)
  })

  test('any other PDF is turned away', () => {
    expect(() => fromDemiplane({ title: 'Invoice' }, 'x')).toThrow(DemiplaneError)
  })
})
