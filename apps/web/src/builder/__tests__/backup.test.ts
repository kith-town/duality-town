import { describe, expect, test } from 'bun:test'
import { campaignFixture } from '../../campaigns/__tests__/fixture'
import { exportCampaigns, importCampaigns } from '../../campaigns/backup'
import { entriesOf, FORMAT_VERSION, fileName, ImportError, parseJson } from '../../lib/backup'
import { exportCharacters, importCharacters } from '../backup'
import { type Character, newCharacter, setClass } from '../character'
import { CHARACTER_SCHEMA_URL, characterJsonSchema, characterSchema } from '../schema'
import { newCompanion } from '../wilds'

let n = 0
const newId = () => `new${++n}`
/** A file as it would be read back: through JSON, so nothing is shared by reference. */
const roundTrip = (o: unknown) => JSON.parse(JSON.stringify(o))

function played(): Character {
  const c = setClass(newCharacter('abc12345'), 'ranger')
  return {
    ...c,
    name: 'Wren',
    companion: { ...newCompanion(), name: 'Pip', training: [{ option: 'vicious', step: 'range' }] },
    levels: [
      {
        experience: 'Tracker',
        advancements: [{ kind: 'traits', tier: 2, traits: ['agility', 'instinct'] }],
        card: null,
        exchange: null
      }
    ],
    cardChoices: { vitality: ['hp', 'stress'] },
    play: {
      ...c.play,
      hp: 2,
      gold: { handfuls: 3, bags: 1, chest: 0 },
      notes: 'Owes Moss a favour',
      inventory: [{ name: 'Lantern oil', note: 'Burns an hour a flask', qty: 3 }]
    }
  }
}

describe('character files', () => {
  test('an export names its format and schema and holds the characters', () => {
    const file = exportCharacters([played()])
    expect(file.format).toBe('duality.town/characters')
    expect(file.version).toBe(FORMAT_VERSION)
    expect(file.schema).toBe(CHARACTER_SCHEMA_URL)
    expect(file.characters?.[0]?.name).toBe('Wren')
  })

  test('a character comes back whole, under a new id', () => {
    const c = played()
    const { items, rejected } = importCharacters(roundTrip(exportCharacters([c])), newId)
    expect(rejected).toBe(0)
    const back = items[0] as Character
    expect(back.id).not.toBe(c.id)
    expect({ ...back, id: c.id, updatedAt: c.updatedAt }).toEqual(c)
  })

  test('a fresh character is valid against the published schema', () => {
    expect(characterSchema.safeParse(newCharacter('x')).success).toBe(true)
    expect(characterSchema.safeParse(played()).success).toBe(true)
  })

  test('a picture kept only in this browser is left out; an uploaded one stays', () => {
    const local = { ...played(), portrait: { kind: 'local' as const } }
    const upload = { ...played(), portrait: { kind: 'upload' as const, key: 'k1' } }
    expect(exportCharacters([local]).characters?.[0]?.portrait).toBeNull()
    const { items } = importCharacters(roundTrip(exportCharacters([local, upload])), newId)
    expect(items.map(c => c.portrait)).toEqual([null, { kind: 'upload', key: 'k1' }])
  })

  test('an older save missing newer fields is filled in', () => {
    const { companion: _c, cardChoices: _k, play, ...old } = played()
    const { shortRests: _s, ...oldPlay } = play
    const { items } = importCharacters(roundTrip({ ...old, play: oldPlay }), newId)
    expect(items[0]?.companion).toBeNull()
    expect(items[0]?.play.shortRests).toBe(0)
  })

  test('a bare character, an array and an envelope all import', () => {
    const c = roundTrip(played())
    expect(importCharacters(c, newId).items).toHaveLength(1)
    expect(importCharacters([c, c], newId).items).toHaveLength(2)
    const ids = importCharacters([c, c], newId).items.map(x => x.id)
    expect(new Set(ids).size).toBe(2)
  })

  test('broken entries are counted, not imported', () => {
    const good = roundTrip(played())
    const bad = { ...good, traits: 'strong' }
    const { items, rejected } = importCharacters([good, bad, { hello: 1 }], newId)
    expect(items).toHaveLength(1)
    expect(rejected).toBe(2)
  })

  test('a file with nothing readable says so', () => {
    expect(() => importCharacters([{ version: 1, traits: 3 }], newId)).toThrow(
      'The character in this file could not be read.'
    )
    expect(() =>
      importCharacters({ format: 'duality.town/characters', version: 1, characters: [] }, newId)
    ).toThrow('This file has no characters in it.')
  })

  test('a campaign file is not read as characters, nor a newer format', () => {
    const file = roundTrip(exportCampaigns([campaignFixture()]))
    expect(() => importCharacters(file, newId)).toThrow('This is a campaigns file, not characters.')
    expect(() =>
      entriesOf({ format: 'duality.town/characters', version: 99, characters: [] }, 'characters')
    ).toThrow(ImportError)
  })

  test("another site's file, or a version that is no number, is refused", () => {
    expect(() =>
      entriesOf(
        { format: 'elsewhere.example/characters', version: 1, characters: [] },
        'characters'
      )
    ).toThrow('This file is not a duality.town characters backup.')
    expect(() =>
      entriesOf({ format: 'duality.town/characters', version: '1', characters: [] }, 'characters')
    ).toThrow('This file names no version this site can read.')
  })

  test('the published JSON Schema has its URL as $id and every stored field', () => {
    const s = characterJsonSchema() as {
      $id: string
      properties: Record<string, unknown>
      required: string[]
    }
    expect(s.$id).toBe(CHARACTER_SCHEMA_URL)
    // Optional: only an import (importNotes), the player's choice (private, description, carried, homebrew), a Warlock (patron), a feature's choice (picks) or a Martial Artist (stances) sets them.
    expect(Object.keys(s.properties).sort()).toEqual(
      [
        ...Object.keys(newCharacter('x')),
        ...[
          'carried',
          'description',
          'homebrew',
          'importNotes',
          'patron',
          'picks',
          'private',
          'stances'
        ]
      ].sort()
    )
    expect(s.required).toContain('play')
  })

  test('not JSON, and file names', () => {
    expect(() => parseJson('{nope')).toThrow('This file is not JSON.')
    expect(fileName('Wren of the Élan Vale!')).toMatch(
      /^wren-of-the-elan-vale-\d{4}-\d\d-\d\d\.json$/
    )
    expect(fileName('')).toMatch(/^export-/)
  })
})

describe('campaign files', () => {
  test('a campaign comes back under a new id; links to absent characters drop to name and level', () => {
    const c = campaignFixture()
    const file = roundTrip(exportCampaigns([c]))
    const { items } = importCampaigns(file, newId, new Set(['here']))
    const back = items[0]
    expect(back?.id).not.toBe(c.id)
    expect(back?.party.map(m => m.characterId)).toEqual(['here', null])
    expect(back?.party[1]?.name).toBe('Gone')
    expect(back?.encounters).toEqual(c.encounters)
  })

  test('a campaign without its lists is rejected', () => {
    expect(() =>
      importCampaigns([{ version: 1, name: 'x', party: 'no' }], newId, new Set())
    ).toThrow('The campaign in this file could not be read.')
  })
})

test('the schema URL is on the site the data API names', async () => {
  const { SITE } = await import('daggerheart-reference/api')
  expect(CHARACTER_SCHEMA_URL.startsWith(`${SITE}/`)).toBe(true)
})

describe('custom items in files', () => {
  test('an older file with plain item names imports as items of one', () => {
    const old = { ...played(), play: { ...played().play, inventory: ['Rope', ' '] } }
    const file = roundTrip({ ...exportCharacters([played()]), characters: [old] })
    const { items } = importCharacters(file, newId)
    expect(items[0]?.play.inventory).toEqual([{ name: 'Rope', note: '', qty: 1 }])
  })

  test('the schema refuses an item with no name or a count below one', () => {
    const bad = (inventory: unknown) =>
      characterSchema.safeParse({ ...played(), play: { ...played().play, inventory } }).success
    expect(bad([{ name: '', note: '', qty: 1 }])).toBe(false)
    expect(bad([{ name: 'Rope', note: '', qty: 0 }])).toBe(false)
    expect(bad([{ name: 'Rope', note: '', qty: 2 }])).toBe(true)
  })
})

test('a PDF picked as a backup points to the Demiplane import', () => {
  expect(() => parseJson('%PDF-1.7\n…')).toThrow('From Demiplane')
})
