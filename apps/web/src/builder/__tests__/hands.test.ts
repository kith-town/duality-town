import { describe, expect, test } from 'bun:test'
import { type Character, newCharacter, setClass, UNARMED } from '../character'
import { find } from '../data'
import { armorAfter, barehanded, type Hands, swapIn } from '../hands'

const armed = (hands: Partial<Hands>, over: Partial<Character> = {}): Character => ({
  ...setClass(newCharacter('t'), 'bard'),
  ...hands,
  ...over
})

describe('swapping a carried weapon in', () => {
  test('the weapons this file uses are what it says they are', () => {
    expect(find.weapon('longbow')).toMatchObject({ slot: 'primary', burden: 'Two-Handed' })
    expect(find.weapon('broadsword')).toMatchObject({ slot: 'primary', burden: 'One-Handed' })
    expect(find.weapon('round-shield')).toMatchObject({ slot: 'secondary' })
  })

  test('what it replaces is carried in its place', () => {
    const c = armed({ primary: 'broadsword', carried: ['rapier', 'whip'] })
    expect(swapIn(c, 0)).toEqual({
      primary: 'rapier',
      secondary: null,
      carried: ['broadsword', 'whip']
    })
  })

  test('two of the same weapon stay two', () => {
    const c = armed({ primary: 'rapier', carried: ['rapier'] })
    expect(swapIn(c, 0)).toEqual({ primary: 'rapier', secondary: null, carried: ['rapier'] })
  })

  test('an armor mark past the slots left goes with the shield', () => {
    const c = armed(
      { primary: 'broadsword', secondary: 'round-shield' },
      { armor: 'leather-armor' }
    )
    const bow = { primary: 'longbow', secondary: null, carried: [] }
    expect(armorAfter({ ...c, play: { ...c.play, armor: 4 } }, bow)).toEqual({ armor: 3 })
  })

  test('a Brawler puts every weapon away to fight barehanded', () => {
    const c = armed({ primary: 'broadsword', secondary: 'round-shield' }, { class: 'brawler' })
    const stowed = ['broadsword', 'round-shield']
    expect(barehanded(c)).toEqual({ primary: UNARMED, secondary: null, carried: stowed })
    expect(barehanded({ ...c, carried: ['whip'] })).toHaveProperty('why')
  })

  test('a two-handed primary puts away the secondary too, when there is room', () => {
    const c = armed({ primary: 'broadsword', secondary: 'round-shield', carried: ['longbow'] })
    expect(swapIn(c, 0)).toEqual({
      primary: 'longbow',
      secondary: null,
      carried: ['broadsword', 'round-shield']
    })
    expect(swapIn({ ...c, carried: ['longbow', 'whip'] }, 0)).toHaveProperty('why')
    // One left from before the hands were full stays where it is when there is no room.
    const bow = { primary: 'longbow', secondary: 'round-shield', carried: ['shortbow', 'whip'] }
    expect(swapIn(armed(bow), 0)).toMatchObject({
      secondary: 'round-shield',
      carried: ['longbow', 'whip']
    })
    expect(swapIn(armed({ ...bow, carried: ['rapier'] }), 0)).toEqual({
      primary: 'rapier',
      secondary: null,
      carried: ['longbow', 'round-shield']
    })
    // Combat Training ignores burden.
    expect(swapIn({ ...c, class: 'warrior' }, 0)).toMatchObject({ secondary: 'round-shield' })
  })

  test('a secondary needs a free hand, and an empty one is just filled', () => {
    expect(swapIn(armed({ primary: 'longbow', carried: ['round-shield'] }), 0)).toHaveProperty(
      'why'
    )
    expect(swapIn(armed({ primary: UNARMED, carried: ['round-shield'] }), 0)).toHaveProperty('why')
    expect(swapIn(armed({ primary: 'broadsword', carried: ['round-shield'] }), 0)).toEqual({
      primary: 'broadsword',
      secondary: 'round-shield',
      carried: []
    })
  })

  test('a weapon above the character’s tier can be carried, not equipped', () => {
    expect(
      swapIn(armed({ primary: 'broadsword', carried: ['improved-rapier'] }), 0)
    ).toHaveProperty('why')
  })
})
