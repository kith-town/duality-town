import { describe, expect, test } from 'bun:test'
import { newCharacter } from '../character'
import { limitsIn, movesFor, refreshed, takeRest, useKey, usesOf } from '../rests'

const sheet = (tier: number, companionSlots = 0) => ({ tier, hopeMax: 6, companionSlots })
const play = (patch = {}) => ({ ...newCharacter('t').play, ...patch })

describe('limited uses', () => {
  test('a text names its limits in order', () => {
    expect(limitsIn('Once per rest, do a thing. Once per long rest, another.')).toEqual([
      { kind: 'rest', label: 'Once per rest' },
      { kind: 'long', label: 'Once per long rest' }
    ])
    expect(limitsIn('You can do this 3 times per long rest.')).toEqual([
      { kind: 'long', label: '3 times per long rest' }
    ])
    expect(limitsIn('once per session')).toEqual([{ kind: 'session', label: 'Once per session' }])
    expect(limitsIn('Once per short rest')).toEqual([
      { kind: 'rest', label: 'Once per short rest' }
    ])
    expect(limitsIn('Spend a Hope to reroll.')).toEqual([])
  })

  test('a feature with several uses has a mark for each', () => {
    const songs = usesOf('subclass:Foundation:Gifted Performer', 'once each per long rest')
    expect(songs.map(s => [s.kind, s.label])).toEqual([
      ['long', 'Relaxing Song'],
      ['long', 'Epic Song'],
      ['long', 'Heartbreaking Song']
    ])
    expect(usesOf('subclass:Mastery:Reliable Backup', 'three times per session')).toHaveLength(2)
    expect(usesOf('card:x', 'Once per rest')).toEqual(limitsIn('Once per rest'))
  })

  test('a short rest brings back per-rest uses, a long rest per-long-rest ones too', () => {
    const used = [
      useKey('rest', 'card:a', 0),
      useKey('long', 'card:b', 0),
      useKey('session', 'c', 0)
    ]
    expect(refreshed(used, 'short')).toEqual(used.slice(1))
    expect(refreshed(used, 'long')).toEqual(used.slice(2))
    expect(refreshed(used, 'session')).toEqual(used.slice(0, 2))
  })
})

describe('taking a rest', () => {
  test('a short rest clears 1d4 + tier, never below zero, and counts itself', () => {
    const r = takeRest(
      play({ hp: 5, stress: 2 }),
      sheet(2),
      'short',
      [{ move: 'wounds' }, { move: 'stress' }],
      () => 3
    )
    expect(r.patch).toMatchObject({ hp: 0, stress: 0, shortRests: 1 })
    expect(r.lines[0]).toBe('Tend to Wounds: rolled 3 + 2, cleared 5 Hit Points')
    expect(r.lines[1]).toBe('Clear Stress: rolled 3 + 2, cleared 2 Stress')
  })

  test('a move spent on an ally leaves this sheet alone', () => {
    const r = takeRest(
      play({ hp: 4 }),
      sheet(1),
      'short',
      [{ move: 'wounds', ally: true }],
      () => 4
    )
    expect(r.patch.hp).toBe(4)
    expect(r.lines[0]).toContain('an ally clears 5 Hit Points')
  })

  test('a long rest clears everything chosen and resets the short rest count', () => {
    const r = takeRest(
      play({ hp: 6, armor: 3, shortRests: 3, used: [useKey('long', 'x', 0)] }),
      sheet(1),
      'long',
      [{ move: 'wounds' }, { move: 'armor' }],
      () => 1
    )
    expect(r.patch).toMatchObject({ hp: 0, armor: 0, shortRests: 0, used: [] })
    expect(r.lines.at(-1)).toBe('1 limited use refreshed')
  })

  test('Prepare gains a Hope, two together, and stops at six', () => {
    const r = takeRest(
      play({ hope: 4 }),
      sheet(1),
      'short',
      [{ move: 'prepare', together: true }, { move: 'prepare' }],
      () => 1
    )
    expect(r.patch.hope).toBe(6)
    expect(r.lines[1]).toBe('Prepare: gained 0 Hope (Hope is full)')
  })

  test('only two moves count, and projects are a long rest move', () => {
    const r = takeRest(
      play({ hp: 3, stress: 3, armor: 3 }),
      sheet(1),
      'long',
      [{ move: 'wounds' }, { move: 'stress' }, { move: 'armor' }],
      () => 1
    )
    expect(r.patch).toMatchObject({ hp: 0, stress: 0, armor: 3 })
    expect(movesFor('short')).not.toContain('project')
    expect(movesFor('long')).toContain('project')
    // Martial Preparation (SRD p.28) only while a Slayer is in the party.
    expect(movesFor('short')).not.toContain('martial')
    expect(movesFor('short', { martial: true })).toContain('martial')
  })

  test('a Vampire loses a Feed token at a long rest only (SRD p.45)', () => {
    const vampire = { ...sheet(1), feeds: true }
    expect(takeRest(play({ feed: 2 }), vampire, 'long', [], () => 1).patch.feed).toBe(1)
    expect(takeRest(play({ feed: 0 }), vampire, 'long', [], () => 1).patch.feed).toBeUndefined()
    expect(takeRest(play({ feed: 2 }), vampire, 'short', [], () => 1).patch.feed).toBeUndefined()
  })

  test('a companion clears Stress with you and returns at a long rest', () => {
    const short = takeRest(
      play({ stress: 4, companionStress: 2 }),
      sheet(1, 3),
      'short',
      [{ move: 'stress' }],
      () => 2
    )
    expect(short.patch).toMatchObject({ stress: 1, companionStress: 0 })
    const long = takeRest(play({ companionStress: 3 }), sheet(1, 3), 'long', [], () => 1)
    expect(long.patch.companionStress).toBe(2)
    expect(long.lines).toContain('Your companion returns with 1 Stress cleared')
  })
})
